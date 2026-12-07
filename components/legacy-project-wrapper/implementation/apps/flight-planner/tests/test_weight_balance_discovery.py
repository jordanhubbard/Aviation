"""Owned-store and synthetic transport qualification of private W&B discovery."""
from contextlib import ExitStack
from io import BytesIO
import importlib
import json
from pathlib import Path
import socket
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

import httpx
from pypdf import PdfWriter

ROOT=Path(__file__).resolve().parents[1]/'backend/app/services/aircraft_library'
PACKAGE='owned_wb_discovery_core'
package=types.ModuleType(PACKAGE);package.__path__=[str(ROOT)];sys.modules[PACKAGE]=package
wb=importlib.import_module(PACKAGE+'.weight_balance_discovery')
source=importlib.import_module(PACKAGE+'.discovery')
real_client=httpx.Client


def pdf(title):
    writer=PdfWriter();writer.add_blank_page(width=100,height=100);writer.add_metadata({'/Title':'Owned synthetic '+title})
    stream=BytesIO();writer.write(stream);return stream.getvalue()


class Clock:
    def __init__(self):self.value=0;self.sleeps=[]
    def __call__(self):return self.value
    def sleep(self,value):self.sleeps.append(value);self.value+=value


class SourceHTTP:
    """Real PublicWeb loops over a synthetic socket/HTTP port, never a listener."""
    def __init__(self,responses):self.responses=responses;self.requests=[];self.connects=[];self.timeouts=[];self.sni=[];self.reads=[];self.closed=0
    def __enter__(self):
        fixture=self
        class Sock:
            def settimeout(self,value):fixture.timeouts.append(value)
            def connect(self,address):fixture.connects.append(address)
            def close(self):fixture.closed+=1
        class Context:
            def wrap_socket(self,sock,server_hostname):fixture.sni.append(server_hostname);return sock
        class Connection:
            def __init__(self,host,port,timeout):self.host=host;self.sock=None
            def request(self,method,path,headers):self.path=path;fixture.requests.append((self.host,path,headers))
            def getresponse(self):
                value=fixture.responses.get((self.host,self.path))
                if value is None:
                    value=(404,{},b'') if self.path=='/robots.txt' else (200,{'content-type':'application/pdf'},pdf(self.path))
                status,headers,body=value
                class Response:
                    def __init__(self):self.status=status;self.offset=0
                    def getheaders(self):return list(headers.items())
                    def read(self,n):
                        chunk=body[self.offset:self.offset+n];self.offset+=len(chunk);fixture.reads.append(len(chunk));return chunk
                return Response()
            def close(self):fixture.closed+=1
        def addresses(host,port):
            if host=='private-dns.example':raise source.AcquisitionError('Only public internet sources are allowed')
            return [(socket.AF_INET,socket.SOCK_STREAM,0,'',('93.184.216.34',port))]
        self.stack=ExitStack()
        self.stack.enter_context(patch.object(source,'public_address',addresses))
        self.stack.enter_context(patch.object(source.socket,'socket',lambda *_args:Sock()))
        self.stack.enter_context(patch.object(source.ssl,'create_default_context',lambda:Context()))
        self.stack.enter_context(patch.object(source.http.client,'HTTPConnection',Connection))
        return self
    def __exit__(self,*args):return self.stack.__exit__(*args)


class SearchFixture:
    def __init__(self,rows=None,failures=0):self.rows=rows or [];self.calls=[];self.failures=failures
    def query(self,query):
        self.calls.append(query)
        if len(self.calls)<=self.failures:raise source.AcquisitionError('Untrusted provider error must not be retained')
        return iter(self.rows)


class DiscoveryTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory(prefix='owned-wb-discovery-')
        self.addCleanup(self.temp.cleanup)
        self.store=wb.Store(Path(self.temp.name)/'owned')
        self.clock=Clock()
        self.dns=patch.object(source.socket,'getaddrinfo',side_effect=AssertionError('Forbidden normal DNS'));self.dns.start();self.addCleanup(self.dns.stop)
        self.providers=patch.object(source.httpx,'Client',side_effect=AssertionError('Forbidden configured provider'));self.providers.start();self.addCleanup(self.providers.stop)

    def run_discovery(self,search,**options):
        return wb.discover_weight_balance(self.store,{'icao':'C172'},search=search,clock=self.clock,sleeper=self.clock.sleep,**options)

    def test_query_preview_is_pure_quoted_bounded_and_never_asserts_scope(self):
        with patch.object(wb,'PublicWeb',side_effect=AssertionError('No web on preview')),patch.object(wb,'Search',side_effect=AssertionError('No provider on preview')):
            first=wb.query_plan({'icao':'c172','manufacturer':'Cessna" site:unsafe.example','model':'172\nSkyhawk','tails':['OWN-TEST']})
            self.assertEqual(first,wb.query_plan({'icao':'c172','manufacturer':'Cessna" site:unsafe.example','model':'172\nSkyhawk','tails':['OWN-TEST']}))
        self.assertEqual(len(first['queries']),4);self.assertFalse(first['aircraft_scope_verified'])
        self.assertEqual(first['maximum_installed_seats_scope'],8)
        self.assertTrue(all('site:' not in q and 'OWN-TEST' not in q and '\n' not in q for q in first['queries']))
        self.assertFalse(first['automatic_numeric_promotion'])
        self.assertEqual(self.store.list('C172'),[])

    def test_unsafe_urls_are_refused_without_copying_credentials(self):
        for url in ['https://u:secret@example.com/a.pdf','http://127.0.0.1/a','http://[::1]/a','https://localhost./a',
                    'https://x.internal/a','https://x.local/a','https://example.com/a?TOKEN=secret','ftp://example.com/a','https://example.com:8443/a','https://example.com/a b.pdf','https://example.com/a'+chr(127)+'.pdf']:
            with self.subTest(url=url),self.assertRaises(source.AcquisitionError):wb.source_url(url)
        self.assertEqual(wb.source_url('https://PUBLIC.EXAMPLE./a.pdf#page=2'),'https://public.example/a.pdf')

    def test_limits_and_maximum_require_explicit_bounded_integers(self):
        for values in [dict(queries=5),dict(source_bytes=0),dict(source_requests=True),dict(host_interval_seconds=2)]:
            with self.assertRaises(ValueError):wb.DiscoveryLimits(**values)
        for maximum in [True,0,6,1.5]:
            with self.assertRaises(ValueError):self.run_discovery(SearchFixture(),maximum=maximum)
        with self.assertRaises(ValueError):self.run_discovery(SearchFixture(),limits={})

    def test_pacing_and_hostname_quota_count_normalized_hosts(self):
        budget=wb.SourceBudget(wb.DiscoveryLimits(requests_per_host=2),clock=self.clock,sleeper=self.clock.sleep)
        budget.before_request('https://PUBLIC.example/a');budget.before_request('https://public.example./b')
        self.assertEqual(self.clock.sleeps,[1]);self.assertEqual(budget.requests,2)
        with self.assertRaises(wb.DiscoveryExhausted):budget.before_request('http://public.example/c')
        budget.before_request('https://other.example/a')
        self.assertEqual(budget.summary()['maximum_host_request_attempts'],2)

    def test_global_request_deadline_and_clock_bounds(self):
        budget=wb.SourceBudget(wb.DiscoveryLimits(source_requests=1),clock=self.clock,sleeper=self.clock.sleep)
        budget.before_request('https://a.example/a')
        with self.assertRaises(wb.DiscoveryExhausted):budget.before_request('https://b.example/a')
        self.clock.value=180
        with self.assertRaises(wb.DiscoveryExhausted):budget.timeout(25)
        self.clock.value=-1
        with self.assertRaises(wb.DiscoveryExhausted):budget.remaining_time()
        self.clock.value=float('nan')
        with self.assertRaises(wb.DiscoveryExhausted):budget.remaining_time()

    def test_source_bytes_remain_cumulative_when_second_response_is_refused(self):
        budget=wb.SourceBudget(wb.DiscoveryLimits(source_bytes=10,pdf_bytes=10),clock=self.clock,sleeper=self.clock.sleep)
        with SourceHTTP({('a.example','/a'):(200,{'content-type':'application/pdf'},b'abcdef'),
                         ('b.example','/b'):(200,{'content-type':'application/pdf'},b'ghijkl')}) as transport:
            web=source.PublicWeb(budget=budget)
            self.assertEqual(web.get('https://a.example/a')['content'],b'abcdef')
            with self.assertRaises(wb.DiscoveryExhausted):web.get('https://b.example/b')
        self.assertEqual(budget.bytes,10);self.assertTrue(transport.closed)
        self.assertTrue(all(address[0]=='93.184.216.34' for address in transport.connects))
        self.assertTrue(all(value<=25 for value in transport.timeouts))

    def test_html_and_pdf_header_bounds_refuse_before_ingestion(self):
        budget=wb.SourceBudget(wb.DiscoveryLimits(html_bytes=10,pdf_bytes=20),clock=self.clock,sleeper=self.clock.sleep)
        with SourceHTTP({('a.example','/page'):(200,{'content-type':'text/html'},b'x'*30),
                         ('b.example','/big'):(200,{'content-type':'application/pdf','content-length':'100'},b'x'*100)}):
            web=source.PublicWeb(budget=budget)
            with self.assertRaises(source.AcquisitionError):web.get('https://a.example/page')
            self.assertEqual(budget.bytes,11)
            with self.assertRaises(source.AcquisitionError):web.get('https://b.example/big')
            self.assertEqual(budget.bytes,11)
        self.assertEqual(self.store.list('C172'),[])

    def test_robots_and_redirects_share_request_and_host_budgets(self):
        budget=wb.SourceBudget(wb.DiscoveryLimits(source_requests=3,requests_per_host=3),clock=self.clock,sleeper=self.clock.sleep)
        responses={('a.example','/robots.txt'):(302,{'location':'/robots-real'},b''),('a.example','/robots-real'):(200,{},b'User-agent: *\nAllow: /\n'),
                   ('a.example','/start'):(302,{'location':'https://b.example/end'},b'')}
        with SourceHTTP(responses) as transport:
            with self.assertRaises(wb.DiscoveryExhausted):source.PublicWeb(budget=budget).get('https://a.example/start')
        self.assertEqual(len(transport.requests),3);self.assertEqual(budget.requests,3)

    def test_private_redirect_is_refused_before_a_private_connection(self):
        budget=wb.SourceBudget(clock=self.clock,sleeper=self.clock.sleep)
        with SourceHTTP({('a.example','/start'):(302,{'location':'http://127.0.0.1/private'},b'')}) as transport:
            with self.assertRaises(source.AcquisitionError):source.PublicWeb(budget=budget).get('https://a.example/start')
        self.assertTrue(all(host=='a.example' for host,_path,_headers in transport.requests))

    def test_duplicate_originals_keep_provenance_without_numeric_promotion_or_jobs(self):
        data1,data2=pdf('one'),pdf('two')
        rows=[dict(url='https://a.example/page',title='Owned page',provider='fixture')]
        html=b'<a href="one.pdf">one</a><a href="copy.pdf">copy</a><a href="two.pdf">two</a>'
        with SourceHTTP({('a.example','/page'):(200,{'content-type':'text/html'},html),
                         ('a.example','/one.pdf'):(200,{'content-type':'application/pdf'},data1),
                         ('a.example','/copy.pdf'):(200,{'content-type':'application/pdf'},data1),
                         ('a.example','/two.pdf'):(200,{'content-type':'application/pdf'},data2)}):
            result=wb.discover_weight_balance(self.store,{'icao':'C172','variant':'Requested only','revision':'Requested revision','tails':['OWN-TEST']},
                search=SearchFixture(rows),clock=self.clock,sleeper=self.clock.sleep)
        self.assertEqual(result['unique_originals'],2);self.assertEqual(result['numeric_records_created'],0)
        self.assertFalse(result['automatic_model_processing']);self.assertFalse(result['coverage']['complete'])
        documents=self.store.list('C172')
        self.assertEqual(len(documents),2);self.assertEqual(sum(len(row['sources']) for row in documents),3)
        for row in documents:
            self.assertEqual(row['metadata']['kind'],'OTHER');self.assertEqual(row['metadata']['tails'],[])
            self.assertEqual(row['metadata']['variant'],'');self.assertEqual(row['metadata']['revision'],'')
            for acquisition in row['sources']:
                self.assertEqual(acquisition['provenance']['purpose'],'weight-balance')
                self.assertEqual(acquisition['provenance']['aircraft_match'],'unverified')
        with self.store.connection() as connection:
            self.assertEqual(connection.execute('SELECT COUNT(*) FROM jobs').fetchone()[0],0)
            self.assertEqual(connection.execute("SELECT COUNT(*) FROM sqlite_master WHERE name='wb_catalog_records'").fetchone()[0],0)

    def test_candidate_result_attempt_and_link_limits_preserve_partial_progress(self):
        rows=[dict(url='https://a.example/'+str(i)+'.pdf',title='Owned') for i in range(100)]
        search=SearchFixture(rows)
        with SourceHTTP({}):
            result=self.run_discovery(search,limits=wb.DiscoveryLimits(results_per_query=3,candidates=2,candidate_attempts=1))
        self.assertEqual(len(search.calls),4);self.assertEqual(len(result['candidates']),2)
        self.assertEqual(result['candidate_attempts'],1);self.assertTrue(result['attempt_limit_reached'])
        self.assertEqual(result['unique_originals'],1)
        with SourceHTTP({('a.example','/page'):(200,{'content-type':'text/html'},b'<a href="one.pdf">1</a><a href="two.pdf">2</a>')}):
            result=self.run_discovery(SearchFixture([dict(url='https://a.example/page')]),limits=wb.DiscoveryLimits(links_per_page=1))
        self.assertEqual(result['unique_originals'],1)

    def test_rejected_provider_and_html_links_do_not_retain_credentials(self):
        rows=[dict(url='https://u:secret@example.com/a'),dict(url='http://localhost/a'),dict(url='https://a.example/page'),None]
        with SourceHTTP({('a.example','/page'):(200,{'content-type':'text/html'},b'<a href="https://x.example/a.pdf?token=secret">bad</a>')}):
            result=self.run_discovery(SearchFixture(rows))
        self.assertGreater(result['rejected_candidates'],0);self.assertNotIn('secret',json.dumps(result))
        self.assertTrue(any(r['status']=='rejected-url' for r in result['results']))

    def test_query_failure_is_redacted_and_all_unavailable_preserves_empty_store(self):
        with SourceHTTP({}):
            result=self.run_discovery(SearchFixture([dict(url='https://a.example/a.pdf')],failures=1))
        self.assertEqual(len(result['search_errors']),1);self.assertNotIn('Untrusted provider',json.dumps(result))
        with self.assertRaisesRegex(source.AcquisitionError,'All targeted'):
            self.run_discovery(SearchFixture(failures=4))
        self.assertEqual(len(self.store.list('C172')),1)

    def test_partially_failed_queries_keep_valid_candidates_instead_of_claiming_all_unavailable(self):
        class Partial:
            def query(self,query):
                yield dict(url='https://a.example/partial.pdf',title='Owned partial')
                raise source.AcquisitionError('Untrusted provider partial error')
        with SourceHTTP({}):result=self.run_discovery(Partial())
        self.assertEqual(result['unique_originals'],1);self.assertEqual(len(result['search_errors']),4)
        self.assertNotIn('Untrusted provider',json.dumps(result))

    def test_private_transport_factory_cannot_accidentally_drop_the_aggregate_budget(self):
        with self.assertRaisesRegex(ValueError,'transport must use'):
            self.run_discovery(SearchFixture(),web_factory=lambda _budget:source.PublicWeb())

    def test_bounded_search_stream_refuses_oversize_and_compressed_replies_and_closes(self):
        for compressed in [False,True]:
            state={'closed':False,'iterations':0}
            class Stream(httpx.SyncByteStream):
                def __iter__(self):
                    for _ in range(4):state['iterations']+=1;yield b'x'*100
                def close(self):state['closed']=True
            def handler(request):
                self.assertEqual(request.headers['accept-encoding'],'identity')
                return httpx.Response(200,headers={'content-encoding':'gzip'} if compressed else {},stream=Stream())
            factory=lambda **options:real_client(transport=httpx.MockTransport(handler),**options)
            with patch.object(source.httpx,'Client',factory):
                search=source.Search(environment={'AIRCRAFT_LIBRARY_SEARCH_URL':'http://127.0.0.1:9999/search'},maximum_response_bytes=100)
                with self.assertRaises(source.AcquisitionError):search.query('Owned query')
            self.assertTrue(state['closed'])
            if compressed:self.assertEqual(state['iterations'],0)

    def test_bounded_search_accepts_small_json_and_limits_records_with_no_real_provider(self):
        payload={'results':[dict(url='https://a.example/'+str(i),title='Owned') for i in range(4)]}
        def handler(request):
            self.assertEqual(request.url.host,'127.0.0.1')
            return httpx.Response(200,stream=httpx.ByteStream(json.dumps(payload).encode()))
        with patch.object(source.httpx,'Client',lambda **options:real_client(transport=httpx.MockTransport(handler),**options)):
            search=source.Search(environment={'AIRCRAFT_LIBRARY_SEARCH_URL':'http://127.0.0.1:9999/search'},maximum_response_bytes=1024,maximum_results=2)
            self.assertEqual(len(search.query('Owned query')),2)


if __name__=='__main__':unittest.main(verbosity=2)
