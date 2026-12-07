"""Private, read-only quantity suggestions over a pinned retained original.

No listener, factory, model, worker, provider, catalog write or admission grant.
"""
from __future__ import annotations

from dataclasses import dataclass, fields
from decimal import Decimal, localcontext
from fractions import Fraction
import json
import math
import re
import sqlite3
import unicodedata

from . import weight_balance_reviews as identities
from .weight_balance_catalog import InvalidRecord, RecordConflict, CatalogUnavailable, identifier, revision
from .weight_balance_sources import ReadLimits, VerificationExhausted, _Reader

_KEYWORDS=('weight','balance','loading','moment','seat','fuel')
_NUMBER=r'[+\-\u2212]?(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)'
_UNIT=r'(?:kg\s*[-\u00b7*]?\s*m|lb(?:s)?(?:\s*[-\u00b7*]\s*|\s+)in|(?:US|U\.S\.)\s*(?:gal(?:lons?)?)(?:\s*(?:/|per)\s*(?:h(?:ou)?rs?|hours?)|\s*/\s*h)?|(?:inches|inch|in|feet|foot|ft|mm|cm|meters?|metres?|m|kilograms?|kg|pounds?|lbs?|gal(?:lons?)?|gph))'
_QUANTITY=re.compile(r'(?<![\w.,+\-\u2212])(?P<number>'+_NUMBER+r')\s*(?P<unit>'+_UNIT+r')(?![A-Za-z])',re.I)
_SEATS=re.compile(r'\b(?:installed\s+seats?|seating\s+capacity|number\s+of\s+seats?|seats?\s+installed)\s*[:=]\s*(?P<number>\d+)\s*(?:seats?)?\s*$',re.I)
_RANGES=re.compile(r'\d\s*(?:to\b|through\b|[-\u2013\u2014])\s*[+\-]?\d',re.I)
_ARITHMETIC=re.compile(r'\d\s*(?:[*/\u00d7]|\bx\b)\s*[+\-]?\d',re.I)
_HINTS=(
 ('mass',r'\b(?:maximum\s+)?(?:take[\s-]?off|gross)\s+(?:weight|mass)\b',('configuration','weight_limits.takeoff_lb')),
 ('mass',r'\b(?:maximum\s+)?ramp\s+(?:weight|mass)\b',('configuration','weight_limits.ramp_lb')),
 ('mass',r'\b(?:maximum\s+)?landing\s+(?:weight|mass)\b',('configuration','weight_limits.landing_lb')),
 ('mass',r'\bzero[\s-]?fuel\s+(?:weight|mass)\b',('configuration','weight_limits.zero_fuel_lb')),
 ('mass',r'\b(?:basic\s+)?empty\s+(?:weight|mass)\b',('empty-condition','empty_weight_lb')),
 ('length',r'\bempty\s+(?:c\.?g\.?|cent(?:er|re)\s+of\s+gravity|arm)\b',('empty-condition','empty_position.arm_in')),
 ('moment',r'\bempty\s+moment\b',('empty-condition','empty_position.moment_lb_in')),
 ('rate',r'\b(?:cruise\s+)?fuel\s+(?:burn|consumption|flow)\b',('fuel-rate','fuel_burn_gph')),
 ('volume',r'\busable\s+fuel\b|\bfuel\s+capacity\s*\(usable\)',('fuel-quantity','usable_capacity_gal')),
)
_HINTS=tuple((unit,re.compile(pattern,re.I),hint) for unit,pattern,hint in _HINTS)


@dataclass(frozen=True)
class CandidateLimits:
    pages: int = 10
    page_bytes: int = 256*1024
    text_bytes: int = 1024*1024
    lines: int = 4096
    line_characters: int = 4096
    facts: int = 128

    def __post_init__(self):
        for item,maximum in zip(fields(self),(10,256*1024,1024*1024,4096,4096,128)):
            value=getattr(self,item.name)
            if type(value) is not int or not 1<=value<=maximum:
                raise ValueError('Candidate limits may only lower private ceilings')


class _ParseBudget:
    def __init__(self,limits):
        self.limits=limits
        self.total_bytes=self.lines=0
        self.page_bytes={}

    def passage(self,page,text):
        size=len(text.encode('utf-8'))
        self.total_bytes+=size
        self.page_bytes[page]=self.page_bytes.get(page,0)+size
        if self.total_bytes>self.limits.text_bytes or self.page_bytes[page]>self.limits.page_bytes:
            raise VerificationExhausted('candidate-text-byte-budget')

    def line(self,text):
        self.lines+=1
        if self.lines>self.limits.lines or len(text)>self.limits.line_characters:
            raise VerificationExhausted('candidate-line-budget')


def _canonical(number,unit):
    """Exact source ratios; decimal display is rounded, fraction remains exact."""
    value=Fraction(Decimal(number.replace(',','').replace('\u2212','-')))
    token=re.sub(r'[\s.\u00b7*_-]','',unit).lower()
    warnings=[]
    if token in {'lb','lbs','pound','pounds'}: factor,canonical,dimension=Fraction(1),'lb','mass'
    elif token in {'kg','kilogram','kilograms'}: factor,canonical,dimension=Fraction(100000000,45359237),'lb','mass'
    elif token in {'in','inch','inches'}: factor,canonical,dimension=Fraction(1),'in','length'
    elif token in {'ft','foot','feet'}: factor,canonical,dimension=Fraction(12),'in','length'
    elif token=='mm': factor,canonical,dimension=Fraction(5,127),'in','length'
    elif token=='cm': factor,canonical,dimension=Fraction(50,127),'in','length'
    elif token in {'m','meter','meters','metre','metres'}: factor,canonical,dimension=Fraction(5000,127),'in','length'
    elif token in {'lbin','lbsin'}: factor,canonical,dimension=Fraction(1),'lb-in','moment'
    elif token=='kgm': factor,canonical,dimension=Fraction(500000000000,5760623099),'lb-in','moment'
    elif token.startswith('usgal'):
        if '/' in token or 'per' in token:
            if not re.fullmatch(r'usgal(?:lon|lons)?(?:/|per)(?:h|hr|hrs|hour|hours)',token):
                return None
            factor,canonical,dimension=Fraction(1),'USgal/h','rate'
        elif re.fullmatch(r'usgal(?:lon|lons)?',token):factor,canonical,dimension=Fraction(1),'USgal','volume'
        else:return None
    else:
        return None
    exact=value*factor
    converted=float(exact)
    if not math.isfinite(converted) or exact and converted==0:
        return None
    with localcontext() as context:
        context.prec=50
        decimal=str(Decimal(exact.numerator)/Decimal(exact.denominator))
    if dimension in {'mass','volume','rate'} and exact<0:warnings.append('negative-quantity-needs-review')
    if dimension=='rate':warnings.append('total-aircraft-fuel-rate-basis-unverified')
    return dict(value=converted,decimal=decimal,numerator=str(exact.numerator),denominator=str(exact.denominator),
                unit=canonical,dimension=dimension,warnings=warnings)


def _hints(quote,dimension):
    matches=[dict(kind=hint[0],field=hint[1]) for unit,pattern,hint in _HINTS if unit==dimension and pattern.search(quote)]
    if dimension=='rate' and re.search(r'\bper[\s-]+engine\b|\beach\s+engine\b',quote,re.I):
        return [],['per-engine-rate-not-total-aircraft']
    if matches and matches[0]['field'].startswith('weight_limits.') and not re.search(r'\bmaximum\b|\bmax\.?|\blimit',quote,re.I):
        return [],['weight-limit-label-unverified']
    if len(matches)>1:
        return [],['ambiguous-field-label']
    return matches,[]


def parse_passage(passage,*,binding,limits=None,budget=None):
    """Pure suggestions from one already admitted passage; offsets are local and absolute."""
    limits=CandidateLimits() if limits is None else limits
    if not isinstance(limits,CandidateLimits):raise InvalidRecord('Explicit candidate limits required')
    budget=_ParseBudget(limits) if budget is None else budget
    if (not isinstance(passage,dict) or type(passage.get('page')) is not int or not 1<=passage['page']<=1500
        or type(passage.get('passage_id')) is not int or passage['passage_id']<=0
        or type(passage.get('offset')) is not int or passage['offset']<0
        or not isinstance(passage.get('label'),str) or len(passage['label'])>128
        or passage.get('candidate_method') not in {'native-text','ocr','reviewed-transcription'}):
        raise InvalidRecord('A bounded indexed passage binding is required')
    text=passage.get('text')
    if not isinstance(text,str):raise InvalidRecord('Indexed passage text is invalid')
    budget.passage(passage['page'],text)
    lines=text.splitlines(keepends=True)
    facts=[];limitations=set();offset=0;truncated=False
    for line_index,raw in enumerate(lines):
        line=raw.rstrip('\r\n')
        budget.line(line)
        context=''.join(lines[max(0,line_index-1):line_index+2])
        context_truncated=len(context)>2048
        context=context[:2048]
        segments=re.finditer(r'[^;\r\n]+',line)
        for segment in segments:
            quote=segment.group()
            if _ARITHMETIC.search(quote):
                limitations.add('arithmetic-or-scaled-quantity-needs-review');continue
            if _RANGES.search(quote):
                limitations.add('range-or-tabular-relationship-needs-review');continue
            if re.search(r'\bmoment\b.*(?:/\s*(?:100|1,?000|10,?000)\b|(?:times|x)\s*10\b)',quote,re.I):
                limitations.add('scaled-moment-needs-review');continue
            matches=list(_QUANTITY.finditer(quote))
            seats=_SEATS.search(quote)
            if seats and not matches:
                number=seats.group('number')
                if len(number)>8:limitations.add('numeric-literal-limit');continue
                count=int(number)
                candidates=[(seats.start('number'),seats.end('number'),number,'seats',
                    dict(value=count,decimal=str(count),numerator=str(count),denominator='1',unit='count',dimension='count',warnings=[]))]
            else:
                candidates=[]
                for match in matches:
                    number,unit=match.group('number','unit')
                    prefix=quote[:match.start()].rstrip()
                    if prefix and (prefix[-1] in '+\u2212' or unicodedata.category(prefix[-1])=='Pd'):
                        limitations.add('detached-or-ambiguous-sign-needs-review');continue
                    if len(number)>96:limitations.add('numeric-literal-limit');continue
                    # Do not salvage part of a compound/scaled unit or spaced grouping.
                    if re.match(r'\s*(?:[/^]|per\b)',quote[match.end():],re.I) or re.search(r'\d\s+$',quote[:match.start()]):
                        limitations.add('ambiguous-unit-or-number-grouping');continue
                    canonical=_canonical(number,unit)
                    if canonical is None:
                        limitations.add('ambiguous-or-unsupported-unit');continue
                    candidates.append((match.start(),match.end(),number,unit,canonical))
            if not candidates and re.search(r'\d',quote) and any(word in quote.lower() for word in _KEYWORDS):
                limitations.add('unparsed-numeric-layout-or-units')
            for start,end,number,unit,canonical in candidates:
                if len(facts)>=limits.facts:
                    truncated=True;limitations.add('fact-count-limit');continue
                hints,warnings=_hints(quote,canonical['dimension'])
                if canonical['dimension']=='count':
                    hints=[dict(kind='configuration',field='seat_count')]
                    if canonical['value']>8 or canonical['value']<1:warnings.append('installed-seat-count-outside-ga-scope')
                # Several quantities on one label line need explicit field mapping.
                if len(candidates)>1:
                    hints=[];warnings.append('multiple-quantities-need-explicit-field-mapping')
                local_start=offset+segment.start()+start
                local_end=offset+segment.start()+end
                fact=dict(page=passage['page'],page_label=passage['label'],passage_id=passage['passage_id'],
                    method=passage['candidate_method'],start=local_start,end=local_end,
                    document_text_offset=passage['offset']+local_start,raw_number=number,raw_unit=unit,
                    quote=quote,context=context,context_truncated=context_truncated,canonical=canonical,
                    field_hints=hints,warnings=sorted(set(warnings+canonical['warnings'])),review_status='unreviewed')
                fact['id']='wbf_'+identities.digest(dict(binding=binding,fact=fact))[:32]
                facts.append(fact)
        offset+=len(raw)
    return facts,sorted(limitations),truncated


def _inputs(type_id,expected_revision,document_id,expected_sha256,expected_index_identity,pages,after_page,limits,read_limits):
    identifier(type_id);revision(expected_revision)
    if not isinstance(document_id,str) or not re.fullmatch(r'doc_[0-9a-f]{32}',document_id):
        raise InvalidRecord('A retained document identifier is required')
    for value in (expected_sha256,expected_index_identity):
        if not isinstance(value,str) or not re.fullmatch(r'[0-9a-f]{64}',value):
            raise InvalidRecord('Exact original and index identities are required')
    if not isinstance(limits,CandidateLimits) or not isinstance(read_limits,ReadLimits):
        raise InvalidRecord('Explicit private candidate/read limits required')
    if type(after_page) is not int or not 0<=after_page<=1500:
        raise InvalidRecord('Invalid candidate page cursor')
    if pages is not None and (not isinstance(pages,list) or not 1<=len(pages)<=limits.pages
        or any(type(page) is not int or not 1<=page<=1500 for page in pages)
        or len(set(pages))!=len(pages) or after_page!=0):
        raise InvalidRecord('Choose unique document pages or an automatic page cursor')


def preview(store,catalog,type_id,*,expected_revision,document_id,expected_sha256,expected_index_identity,
            pages=None,after_page=0,limits=None,read_limits=None):
    """One pinned, query-only read; numeric suggestions never mutate/admit records."""
    limits=CandidateLimits() if limits is None else limits
    read_limits=ReadLimits(documents=1) if read_limits is None else read_limits
    _inputs(type_id,expected_revision,document_id,expected_sha256,expected_index_identity,pages,after_page,limits,read_limits)
    if catalog.connect!=store.connection:raise InvalidRecord('The catalog must belong to the injected Store')
    base=dict(schema_version='aviation/wb-numeric-candidates@1',planning_only=True,candidate_only=True,
        automatic_numeric_promotion=False,source_admission='not-evaluated',flight_eligibility='ineligible',
        type=None,document=dict(id=document_id,sha256=expected_sha256,index_identity=expected_index_identity),
        facts=[],pages=[],next_after_page=None,limitations=[],fingerprint=None,status='indeterminate',
        coverage_complete=False,numeric_records_created=0)
    try:
        with store.connection() as connection:
            connection.execute('PRAGMA query_only=ON');connection.execute('BEGIN')
            reader=_Reader(connection,read_limits)
            old_limit=connection.setlimit(sqlite3.SQLITE_LIMIT_LENGTH,read_limits.value_bytes)
            connection.set_progress_handler(reader.progress,reader.quantum)
            try:
                aircraft=catalog._row(reader,type_id)
                if aircraft['kind']!='type':raise InvalidRecord('An aircraft type is required')
                if aircraft['revision']!=expected_revision:raise RecordConflict('The selected aircraft type changed')
                base['type']=dict(id=type_id,revision=expected_revision,icao=aircraft['data']['icao'],name=aircraft['data']['name'])
                row=reader.execute('SELECT * FROM documents WHERE id=?',(document_id,)).fetchone()
                if row is None or row['status'] not in {'indexed','partial'} or not row['extraction']:
                    raise InvalidRecord('The retained document is not indexed')
                metadata=json.loads(row['metadata']);extraction=json.loads(row['extraction'])
                if not isinstance(metadata,dict) or not isinstance(extraction,dict):
                    raise InvalidRecord('The retained document metadata is invalid')
                if row['icao']!=aircraft['data']['icao'] or metadata.get('icao')!=aircraft['data']['icao']:
                    raise RecordConflict('The retained document is associated with another aircraft type')
                if row['sha256']!=expected_sha256:raise RecordConflict('The original identity changed')
                reader.original(store,row['sha256'])
                if store.index_identity(document_id,connection=reader)!=expected_index_identity:
                    raise RecordConflict('The retained index identity changed')
                page_count=extraction.get('page_count')
                if type(page_count) is not int or not 1<=page_count<=1500:
                    raise InvalidRecord('The retained page count is invalid')
                context={}
                for key in ('title','kind','variant','revision','serial_applicability','scope','notes'):
                    value=metadata.get(key,'')
                    if not isinstance(value,str) or len(value)>2000:raise InvalidRecord('The retained document context is invalid')
                    context[key]=value
                tails=metadata.get('tails',[])
                if not isinstance(tails,list) or len(tails)>100 or any(not isinstance(t,str) or len(t)>12 for t in tails):
                    raise InvalidRecord('The retained aircraft applicability is invalid')
                context['tails']=tails
                base['document'].update(page_count=page_count,context=context)
                if pages is None:
                    clauses=' OR '.join("instr(lower(text),?)>0" for _ in _KEYWORDS)
                    found=[r[0] for r in reader.execute('SELECT DISTINCT page FROM passages WHERE document_id=? AND page>? AND ('+clauses+') ORDER BY page LIMIT ?',
                        (document_id,after_page,*_KEYWORDS,limits.pages+1))]
                    selected=found[:limits.pages]
                    base['next_after_page']=selected[-1] if len(found)>limits.pages else None
                else:selected=sorted(pages)
                if any(type(page) is not int or not 1<=page<=page_count for page in selected):
                    raise InvalidRecord('A selected page is outside the retained document')
                from .ocr_reviews import enrich_passages, VerifiedOCR
                from .transcriptions import VerifiedTranscription
                budget=_ParseBudget(limits);truncated=False
                binding=dict(type=base['type'],document=base['document'])
                for page in selected:
                    passages=[dict(p) for p in reader.execute('SELECT rowid AS passage_id,* FROM passages WHERE document_id=? AND page=? ORDER BY offset,rowid',(document_id,page))]
                    passages=enrich_passages(reader,passages,source_order=True)
                    page_result=dict(page=page,eligible_passages=0,refused_passages=0,limitations=[])
                    reasons=set()
                    if not passages:reasons.add('no-indexed-passage')
                    for passage in passages:
                        if passage.get('source_limit',{}).get('original_image_only'):
                            page_result['refused_passages']+=1;reasons.add('original-image-only');continue
                        if isinstance(passage.get('transcription_review'),VerifiedTranscription):method='reviewed-transcription'
                        elif isinstance(passage.get('ocr_review'),VerifiedOCR):method='ocr'
                        elif passage['method']=='text' and not passage.get('ocr_review') and not passage.get('transcription_review'):method='native-text'
                        else:
                            page_result['refused_passages']+=1;reasons.add('unverified-extraction-method');continue
                        passage['candidate_method']=method
                        page_result['eligible_passages']+=1
                        facts,limitations,limited=parse_passage(passage,binding=binding,limits=limits,budget=budget)
                        remaining=limits.facts-len(base['facts'])
                        if len(facts)>remaining:limited=True
                        base['facts'].extend(facts[:remaining]);reasons.update(limitations)
                        if limited:reasons.add('fact-count-limit');truncated=True
                    page_result['limitations']=sorted(reasons);base['pages'].append(page_result)
                base['status']='candidates' if base['facts'] else 'no-candidates'
                base['limitations']=['aircraft-variant-rights-units-and-layout-require-review','no-sample-class-or-independent-aircraft-inferred']
                if truncated:base['limitations'].append('fact-count-limit')
                base['fingerprint']=identities.digest({k:v for k,v in base.items() if k!='fingerprint'})
                return base
            finally:
                connection.set_progress_handler(None,0);connection.setlimit(sqlite3.SQLITE_LIMIT_LENGTH,old_limit)
    except VerificationExhausted:
        return dict(base,facts=[],pages=[],next_after_page=None,fingerprint=None,status='indeterminate',
                    limitations=['candidate-verification-or-parse-budget-exhausted'])
    except (InvalidRecord,RecordConflict,CatalogUnavailable):
        raise
    except (ValueError,KeyError,TypeError,OSError,RecursionError) as error:
        raise InvalidRecord('Retained source integrity or review provenance could not be verified') from error
    except sqlite3.Error as error:
        raise CatalogUnavailable('Retained candidate storage is unavailable') from error
