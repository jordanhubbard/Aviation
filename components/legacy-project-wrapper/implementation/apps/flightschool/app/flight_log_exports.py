"""Complete owner-filtered downloads or fixed whole-download refusal."""
import csv
from datetime import datetime, timezone
from functools import lru_cache
import hashlib
from io import BytesIO, StringIO
import json
import math
from pathlib import Path
import re
import threading
import unicodedata
from flask import current_app, request
from sqlalchemy import Text, Float, BigInteger, LargeBinary, cast, case, func
from sqlalchemy.exc import SQLAlchemyError
from app import db
from app.models import FlightLog, User, Aircraft
from app.flight_log_data import flight_log_filters, flight_log_id
from app.flight_log_numbers import HOUR_FIELDS, COUNT_FIELDS
from app.flight_log_views import flight_log_response

EXPORT_BYTES = 524288
EXPORT_ROWS = 1000
EXPORT_FIELD_BYTES = 8192
EXPORT_PAGES = 200
_PDF_LOCK = threading.Lock()
EXPORT_FIELDS = (
    ('id','Record ID'), ('booking_id','Booking ID'), ('user_id','Pilot user ID'), ('aircraft_id','Aircraft ID'),
    ('flight_date','Stored flight date/time'), ('created_at','Stored creation date/time'),
    ('updated_at','Stored update date/time'), ('route','Route'), ('departure_airport','Departure'), ('arrival_airport','Arrival'),
    ('alternate_airport','Alternate'), ('remarks','Remarks'), ('weather_conditions','Weather conditions'),
    ('flight_conditions','Flight conditions'), ('approach_types','Stored approach types'),
    ('first_name','Pilot first name'), ('last_name','Pilot last name'),
    ('registration','Aircraft registration'), ('make','Aircraft make'), ('model','Aircraft model')) + HOUR_FIELDS + COUNT_FIELDS

class ExportRefusal(Exception):
    def __init__(self, status): self.status = status


def _export_text(value):
    if isinstance(value,bytes):
        if len(value)>EXPORT_FIELD_BYTES: raise ExportRefusal(413)
        try: value=value.decode('utf-8')
        except UnicodeError: raise ExportRefusal(422) from None
    if not isinstance(value,str): raise ExportRefusal(422)
    try: encoded=value.encode('utf-8')
    except UnicodeError: raise ExportRefusal(422) from None
    if len(encoded)>EXPORT_FIELD_BYTES: raise ExportRefusal(413)
    if any((ord(c)<32 and c not in '\r\n\t') or ord(c)==127 for c in value): raise ExportRefusal(422)
    return value


def _export_query(predicates):
    # SQLite substr of an empty BLOB is NULL; preserve stored empty text separately.
    def bounded(column): return case((column.is_(None),None),else_=func.coalesce(func.substr(cast(column,LargeBinary),1,EXPORT_FIELD_BYTES+1),b''))
    columns=[]
    numeric={name for name,_ in HOUR_FIELDS+COUNT_FIELDS}
    integers={name for name,_ in COUNT_FIELDS}|{'id','booking_id','user_id','aircraft_id'}
    relations={'first_name':User.first_name,'last_name':User.last_name,'registration':Aircraft.registration,'make':Aircraft.make,'model':Aircraft.model}
    for name,_ in EXPORT_FIELDS:
        column=relations[name] if name in relations else getattr(FlightLog,name)
        value=bounded(column)
        if name in numeric or name in integers:
            value=case((column.is_(None),None),(column==cast(column,BigInteger if name in integers else Float),value),else_=b'Unavailable')
        columns.append(value.label(name))
    return (db.session.query(*columns).select_from(FlightLog)
            .outerjoin(User,FlightLog.user_id==User.id).outerjoin(Aircraft,FlightLog.aircraft_id==Aircraft.id)
            .filter(*predicates).order_by(FlightLog.id.desc()).limit(EXPORT_ROWS+1).yield_per(20))


def _export_records(predicates):
    consumed=0
    integers={name for name,_ in COUNT_FIELDS}|{'id','booking_id','user_id','aircraft_id'}
    hours={name for name,_ in HOUR_FIELDS}
    for index,row in enumerate(_export_query(predicates)):
        if index>=EXPORT_ROWS: raise ExportRefusal(413)
        record={};unknown=[];unavailable=[]
        for name,_ in EXPORT_FIELDS:
            raw=row._mapping[name]
            if raw is None:
                value='Unknown';unknown.append(name)
            else:
                value=_export_text(raw)
                if name in integers:
                    if not re.fullmatch(r'(0|[1-9][0-9]{0,18})',value) or int(value)>9223372036854775807:
                        value='Unavailable';unavailable.append(name)
                elif name in hours:
                    try: valid=math.isfinite(float(value)) and float(value)>=0
                    except (ValueError,OverflowError): valid=False
                    if not valid:value='Unavailable';unavailable.append(name)
                elif name in {'flight_date','created_at','updated_at'}:
                    try:datetime.fromisoformat(value)
                    except (ValueError,TypeError):raise ExportRefusal(422) from None
            record[name]=value;consumed+=len(value.encode('utf-8'))
            if consumed>EXPORT_BYTES: raise ExportRefusal(413)
        yield record,unknown,unavailable


def _csv_bytes(predicates,filters,stamp):
    output=BytesIO()
    keys=[name for name,_ in EXPORT_FIELDS]
    def append(values):
        cell=StringIO(newline='');csv.writer(cell,lineterminator='\r\n').writerow(values)
        data=cell.getvalue().encode('utf-8')
        if output.tell()+len(data)>EXPORT_BYTES:raise ExportRefusal(413)
        output.write(data)
    append(['exported_at_utc','selection_filters','unknown_fields','unavailable_fields','guarded_fields']+keys)
    metadata=json.dumps(filters,ensure_ascii=False,sort_keys=True)
    count=0
    for record,unknown,unavailable in _export_records(predicates):
        guarded=[];values=[]
        for name in keys:
            value=record[name]
            if value.startswith("'") or value[:1].isspace() or value.lstrip().startswith(('=','+','-','@')):
                value="'"+value;guarded.append(name)
            values.append(value)
        append([stamp,metadata,json.dumps(unknown),json.dumps(unavailable),json.dumps(guarded)]+values);count+=1
    # Empty exports retain the schema and describe the selection in response headers.
    return output.getvalue(),count


@lru_cache(maxsize=1)
def _pdf_fonts():
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    directory=Path(__file__).resolve().parents[1]/'vendor/flight-log-fonts'
    manifest=json.loads((directory/'manifest.json').read_text())
    if manifest.get('renderer')!='reportlab==5.1.3':raise RuntimeError('Unqualified PDF renderer')
    import reportlab
    if reportlab.Version!='5.1.3':raise RuntimeError('Unqualified PDF renderer')
    fonts=[]
    for index,item in enumerate(manifest['fonts']):
        path=directory/item['file']
        if hashlib.sha256(path.read_bytes()).hexdigest()!=item['sha256']:raise RuntimeError('Unqualified PDF font')
        name='SchoolLogFont'+str(index)
        if name not in pdfmetrics.getRegisteredFontNames():pdfmetrics.registerFont(TTFont(name,str(path),subfontIndex=0))
        font=pdfmetrics.getFont(name);fonts.append((name,font.face.charWidths))
    return fonts


def _pdf_glyph(character,fonts):
    value=ord(character)
    # This renderer does not shape complex scripts or combining sequences. Never
    # advertise a covered glyph alone as evidence of correct script presentation.
    allowed=(0x20<=value<=0x024f or 0x0370<=value<=0x052f or 0x1e00<=value<=0x1eff
             or 0x2000<=value<=0x206f or 0x3000<=value<=0x30ff or 0x3400<=value<=0x9fff
             or 0xf900<=value<=0xfaff or 0xff00<=value<=0xffef)
    if not allowed or unicodedata.category(character).startswith(('M','C')):raise ExportRefusal(422)
    for name,widths in fonts:
        if value in widths:return name,widths[value]*9/1000
    raise ExportRefusal(422)


def _pdf_bytes(predicates,filters,stamp):
    from reportlab.pdfgen import canvas
    fonts=_pdf_fonts();output=BytesIO();pdf=canvas.Canvas(output,pagesize=(595.28,841.89),pageCompression=1)
    pdf.setTitle('My stored flight logs');pdf.setAuthor('Flight School');page=0;y=0;count=0;current_record=None
    def new_page():
        nonlocal page,y
        page+=1
        if page>EXPORT_PAGES:raise ExportRefusal(413)
        pdf.setFont(fonts[0][0],11);pdf.drawString(42,805,'My stored flight logs - page '+str(page))
        pdf.setFont(fonts[0][0],8);pdf.drawString(42,791,'Export UTC '+stamp);pdf.drawString(42,778,'Recorded categories may overlap. Text wraps; tabs use four spaces.')
        y=755
        if current_record is not None:
            pdf.setFont(fonts[0][0],9);pdf.drawString(42,y,'Record '+current_record+' (continued)');y-=13
    def line(parts):
        nonlocal y
        if y<48:pdf.showPage();new_page()
        x=42
        for character,name,width in parts:
            pdf.setFont(name,9);pdf.drawString(x,y,character);x+=width
        y-=13
    def wrapped(value):
        parts=[];width=0
        for character in value.replace('\r\n','\n').replace('\r','\n').expandtabs(4):
            if character=='\n':yield parts;parts=[];width=0;continue
            name,size=_pdf_glyph(character,fonts)
            if width+size>510:yield parts;parts=[];width=0
            parts.append((character,name,size));width+=size
        yield parts
    new_page()
    for parts in wrapped('Selection filters: '+json.dumps(filters,ensure_ascii=False,sort_keys=True)):line(parts)
    for record,unknown,unavailable in _export_records(predicates):
        # Keep a record together whenever it fits a fresh page, with bounded
        # lookahead for this single already-bounded projected row, not the set.
        current_record=None
        lines=list(wrapped('Record '+record['id']))
        for name,label in EXPORT_FIELDS:lines.extend(wrapped(label+': '+record[name]))
        needed=len(lines)
        if (needed<=55 and y-(needed-1)*13<48) or y<100:
            pdf.showPage();new_page()
        current_record=record['id'];count+=1
        for parts in lines:line(parts)
        if y>=48:y-=13
    if not count:
        for parts in wrapped('No stored flight logs match the selected filters.'):line(parts)
    pdf.save();data=output.getvalue()
    if len(data)>EXPORT_BYTES:raise ExportRefusal(413)
    return data,count


def flight_log_export(*,owner_id):
    try:
        predicates,filters,_=flight_log_filters(owner_id=owner_id,export=True)
        formats=request.args.getlist('format')
        if len(formats)>1 or (formats and formats[0] not in {'csv','pdf'}):raise ValueError()
        kind=formats[0] if formats else 'csv'
    except (ValueError,TypeError,OverflowError):return flight_log_response('Invalid flight-log export selection.',400)
    try:
        stamp=datetime.now(timezone.utc).isoformat(timespec='seconds');mime='text/csv; charset=utf-8'
        if kind=='pdf':
            with _PDF_LOCK:
                try:data,count=_pdf_bytes(predicates,filters,stamp)
                except ExportRefusal:raise
                except Exception:raise RuntimeError('PDF renderer unavailable') from None
            mime='application/pdf'
        else:data,count=_csv_bytes(predicates,filters,stamp)
        response=flight_log_response(data);response.headers['Content-Type']=mime
        response.headers['Content-Disposition']='attachment; filename="flight-logs.'+kind+'"'
        response.headers['X-Flight-Log-Exported-At']=stamp
        response.headers['X-Flight-Log-Count']=str(count)
        response.headers['X-Flight-Log-Filters']=json.dumps(filters,sort_keys=True,separators=(',',':'))
        return response
    except ExportRefusal as error:
        return flight_log_response('Flight-log export exceeds supported limits.' if error.status==413 else 'Flight-log export contains unsupported stored text or values.',error.status)
    except (SQLAlchemyError,ValueError,TypeError,OverflowError,UnicodeError,OSError,RuntimeError):
        db.session.rollback();return flight_log_response('Flight-log export is unavailable.',503)
