"""Private, bounded W&B source discovery over the existing manual library.

No listener, job runner, source promotion, model invocation or normal-Store factory.
"""
from __future__ import annotations

from dataclasses import dataclass,fields
import ipaddress
from itertools import islice
import math
import re
import time
from urllib.parse import urlsplit,urlunsplit

from .discovery import AcquisitionError,PublicWeb,Search,acquire_candidates,validate_url
from .store import Store,metadata


@dataclass(frozen=True)
class DiscoveryLimits:
    queries:int=4
    results_per_query:int=20
    candidates:int=40
    search_response_bytes:int=1048576
    source_requests:int=24
    requests_per_host:int=6
    candidate_attempts:int=24
    links_per_page:int=4
    pdf_bytes:int=16777216
    html_bytes:int=1048576
    source_bytes:int=33554432
    deadline_seconds:int=180
    host_interval_seconds:int=1

    def __post_init__(self):
        for field in fields(self):
            value=getattr(self,field.name)
            maximum=field.default
            if type(value) is not int or not 1<=value<=maximum:
                raise ValueError('Discovery bounds must be positive and no greater than the authored profile')


class DiscoveryExhausted(AcquisitionError):
    pass


def source_url(value):
    if not isinstance(value,str) or any(ord(c)<=32 or ord(c)==127 for c in value):raise AcquisitionError('Public source URL required')
    parsed=validate_url(value)
    try:host=parsed.hostname.encode('idna').decode('ascii').lower().rstrip('.')
    except (UnicodeError,AttributeError):raise AcquisitionError('Public source hostname required') from None
    if host=='localhost' or host.endswith(('.localhost','.local','.internal')):
        raise AcquisitionError('Private source hostname refused')
    try:address=ipaddress.ip_address(host)
    except ValueError:address=None
    if address is not None and not address.is_global:raise AcquisitionError('Private source address refused')
    netloc='['+host+']' if ':' in host else host
    if parsed.port is not None:netloc+=':'+str(parsed.port)
    return urlunsplit((parsed.scheme.lower(),netloc,parsed.path or '/',parsed.query,''))


def _identity_term(value):
    # Quote each cleaned identity term; no operator syntax comes from metadata.
    clean=re.sub(r'[^\w ./()-]',' ',value[:80],flags=re.UNICODE)
    return '"'+ ' '.join(clean.split()) +'"' if clean.strip() else ''


def query_plan(values):
    if not isinstance(values,dict):raise ValueError('Explicit aircraft document metadata required')
    data=metadata(values)
    identity=' '.join(filter(None,(_identity_term(data[key]) for key in ['icao','manufacturer','model','variant'])))
    queries=[identity+suffix for suffix in [
        ' "weight and balance" "empty weight" filetype:pdf',
        ' "weight and balance" "center of gravity" filetype:pdf',
        ' "pilot operating handbook" "loading" filetype:pdf',
        ' "fuel consumption" "cruise" filetype:pdf',
    ]]
    return dict(schema_version='aviation/wb-source-plan@1',icao=data['icao'],
        purpose='weight-balance',maximum_installed_seats_scope=8,aircraft_scope_verified=False,
        queries=queries,candidate_only=True,automatic_numeric_promotion=False)


class SourceBudget:
    def __init__(self,limits=None,*,clock=time.monotonic,sleeper=time.sleep):
        self.limits=DiscoveryLimits() if limits is None else limits
        if not isinstance(self.limits,DiscoveryLimits):raise ValueError('Private discovery limits required')
        self.clock,self.sleeper=clock,sleeper
        self.started=self._now();self.requests=0;self.bytes=0;self.hosts={};self.last={};self.refusals=[]

    def _now(self):
        value=self.clock()
        if not isinstance(value,(int,float)) or isinstance(value,bool) or not math.isfinite(value):
            raise DiscoveryExhausted('Source clock unavailable')
        return value

    def refuse(self,reason):
        if reason not in self.refusals:self.refusals.append(reason)
        raise DiscoveryExhausted('Source discovery bound exhausted: '+reason)

    def remaining_time(self):
        elapsed=self._now()-self.started
        if elapsed<0:self.refuse('clock')
        remaining=self.limits.deadline_seconds-elapsed
        if remaining<=0:self.refuse('deadline')
        return remaining

    def before_request(self,url):
        self.remaining_time()
        host=urlsplit(source_url(url)).hostname
        if self.requests>=self.limits.source_requests:self.refuse('requests')
        if self.hosts.get(host,0)>=self.limits.requests_per_host:self.refuse('host-requests')
        now=self._now()
        if host in self.last:
            until=self.last[host]+self.limits.host_interval_seconds
            wait=max(0,until-now)
            if wait:
                if wait>=self.remaining_time():self.refuse('deadline')
                self.sleeper(wait)
                self.remaining_time();now=self._now()
                if now<until:self.refuse('pacing-clock')
        self.requests+=1;self.hosts[host]=self.hosts.get(host,0)+1;self.last[host]=now

    def timeout(self,maximum):
        return min(maximum,self.remaining_time())

    def response_limit(self,maximum,headers):
        self.remaining_time()
        size=self.limits.html_bytes if 'text/html' in headers.get('content-type','').lower() else self.limits.pdf_bytes
        remaining=self.limits.source_bytes-self.bytes
        if remaining<=0:self.refuse('body-bytes')
        return min(maximum,size,remaining)

    def read_size(self,maximum):
        self.remaining_time()
        remaining=self.limits.source_bytes-self.bytes
        if remaining<=0:self.refuse('body-bytes')
        return min(maximum,remaining)

    def consume_bytes(self,size):
        if type(size) is not int or size<0:raise ValueError('Consumed byte count required')
        self.bytes+=size
        if self.bytes>self.limits.source_bytes:self.refuse('body-bytes')
        self.remaining_time()

    def summary(self):
        return dict(source_request_attempts=self.requests,consumed_source_body_bytes=self.bytes,
            hosts=len(self.hosts),maximum_host_request_attempts=max(self.hosts.values(),default=0),
            bound_refusals=list(self.refusals))


def discover_weight_balance(store,values,*,maximum=5,limits=None,clock=time.monotonic,sleeper=time.sleep,
                            web_factory=None,search=None,search_environment=None):
    if not isinstance(store,Store):raise ValueError('Explicit owning aircraft-library Store required')
    if type(maximum) is not int or not 1<=maximum<=5:raise ValueError('Request 1 to 5 unique W&B originals')
    limits=DiscoveryLimits() if limits is None else limits
    if not isinstance(limits,DiscoveryLimits):raise ValueError('Private discovery limits required')
    plan=query_plan(values)
    budget=SourceBudget(limits,clock=clock,sleeper=sleeper)
    web=PublicWeb(budget=budget) if web_factory is None else web_factory(budget)
    if not isinstance(web,PublicWeb) or web.budget is not budget:raise ValueError('The source transport must use this discovery budget')
    search=Search(web,environment=search_environment,maximum_response_bytes=limits.search_response_bytes,
                  maximum_results=limits.results_per_query) if search is None else search
    candidates=[];seen=set();errors=[];rejected=0;calls=0
    for query in plan['queries'][:limits.queries]:
        try:
            budget.remaining_time();calls+=1
            for result in islice(search.query(query),limits.results_per_query):
                if not isinstance(result,dict):rejected+=1;continue
                try:url=source_url(result.get('url'))
                except (AcquisitionError,ValueError,TypeError):rejected+=1;continue
                if url in seen:continue
                seen.add(url)
                if len(candidates)>=limits.candidates:continue
                candidates.append(dict(url=url,title=str(result.get('title',''))[:500],query=query,
                    provider=str(result.get('provider','configured search'))[:80],purpose='weight-balance',
                    maximum_installed_seats_scope=8,aircraft_match='unverified'))
        except AcquisitionError:
            errors.append(dict(query=query,error='Configured search query unavailable or bounded'))
    if calls and len(errors)==calls and not candidates:raise AcquisitionError('All targeted W&B source queries were unavailable')
    # Discovery never asserts a tail association or page/revision applicability.
    values=dict(metadata(values),tails=[],scope='')
    result=acquire_candidates(store,values,candidates,maximum=maximum,web=web,
        maximum_attempts=limits.candidate_attempts,maximum_links=limits.links_per_page,url_normalizer=source_url)
    return dict(result,plan=plan,queries_attempted=calls,search_errors=errors,rejected_candidates=rejected,
        coverage=dict(complete=False,scope='one-bounded-type-source-search',**budget.summary()),
        limits={field.name:getattr(limits,field.name) for field in fields(limits)},numeric_records_created=0,
        automatic_model_processing=False,
        next_action='Retain/index originals locally; review identity, seating, revision, rights, page/layout, units and applicability before proposing W&B candidates.')
