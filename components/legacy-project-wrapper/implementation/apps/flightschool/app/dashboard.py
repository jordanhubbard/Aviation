from app.flight_log_numbers import bounded_numeric_scalar, flight_log_totals
"""Owner dashboard reads: actual log aggregates and complete bounded pagination."""
from datetime import datetime,timedelta,timezone
from decimal import Decimal,InvalidOperation
from types import SimpleNamespace
from flask import current_app,request
from flask_login import current_user
from itsdangerous import URLSafeTimedSerializer,BadSignature
from sqlalchemy import case,cast,String,Float,func,and_,or_
from app import db
from app.models import Booking,FlightLog,Aircraft,User
from app.utils.datetime_utils import as_stored_utc

_DASHBOARD_PAGE_SIZE=20
_DASHBOARD_CURSOR_AGE=3600

class DashboardCursorError(Exception):
    pass


def _dashboard_serializer():
    return URLSafeTimedSerializer(current_app.secret_key,salt='school-owner-dashboard-v1')


def _dashboard_wire_time(value):
    return as_stored_utc(value).isoformat(timespec='microseconds')


def _dashboard_parse_time(value):
    if not isinstance(value,str) or len(value)>40:
        raise DashboardCursorError()
    try:
        parsed=datetime.fromisoformat(value)
        if parsed.tzinfo is None or parsed.utcoffset()!=timedelta(0) or _dashboard_wire_time(parsed)!=value:
            raise DashboardCursorError()
        return parsed
    except (ValueError,TypeError,OverflowError):
        raise DashboardCursorError() from None


def _dashboard_cursor(now):
    values=request.args.getlist('cursor')
    if not values:
        return as_stored_utc(now),None
    if len(values)!=1 or not values[0] or len(values[0])>2048:
        raise DashboardCursorError()
    try:
        payload=_dashboard_serializer().loads(values[0],max_age=_DASHBOARD_CURSOR_AGE)
    except BadSignature:
        raise DashboardCursorError() from None
    if (not isinstance(payload,dict) or set(payload)!={'v','owner','cutoff','start','id'}
            or type(payload['v']) is not int or payload['v']!=1
            or payload['owner']!=str(current_user.id)
            or not isinstance(payload['id'],str) or not payload['id'].isascii()
            or not payload['id'].isdigit() or not 1<=len(payload['id'])<=19
            or payload['id'].startswith('0') or int(payload['id'])>9223372036854775807):
        raise DashboardCursorError()
    cutoff=_dashboard_parse_time(payload['cutoff']);start=_dashboard_parse_time(payload['start'])
    if not as_stored_utc(now)-timedelta(seconds=_DASHBOARD_CURSOR_AGE+5)<=cutoff<=as_stored_utc(now)+timedelta(seconds=5):
        raise DashboardCursorError()
    return cutoff,(start,int(payload['id']))


def _dashboard_bounded_scalar(expression):
    return bounded_numeric_scalar(expression)


def _dashboard_metrics():
    result = flight_log_totals([FlightLog.user_id == current_user.id], fields=(('pic_time', 'PIC hours'),))
    return dict(log_count=result['log_count'], pic_hours=result['categories'][0]['value'])



def _dashboard_label(column,maximum):
    return func.substr(cast(column,String),1,maximum)


def read_dashboard(now):
    """One constant-size complete-history aggregate and at most21 projected rows."""
    cutoff,after=_dashboard_cursor(now)
    metrics=_dashboard_metrics()
    query=db.session.query(
        Booking.id,Booking.start_time,Booking.end_time,Booking.status,Booking.instructor_id,
        _dashboard_label(Aircraft.registration,32),_dashboard_label(Aircraft.make,64),_dashboard_label(Aircraft.model,64),
        _dashboard_label(User.first_name,80),_dashboard_label(User.last_name,80),_dashboard_label(User.email,120),
    ).select_from(Booking).outerjoin(Aircraft,Aircraft.id==Booking.aircraft_id).outerjoin(User,User.id==Booking.instructor_id).filter(
        Booking.student_id==current_user.id,Booking.status.in_(['confirmed','pending']),
        Booking.end_time>cutoff.replace(tzinfo=None),
    )
    if after is not None:
        start,ident=after;start=start.replace(tzinfo=None)
        query=query.filter(or_(Booking.start_time>start,and_(Booking.start_time==start,Booking.id>ident)))
    rows=query.order_by(Booking.start_time,Booking.id).limit(_DASHBOARD_PAGE_SIZE+1).all()
    bookings=[]
    for ident,start,end,status,instructor_id,registration,make,model,first,last,email in rows[:_DASHBOARD_PAGE_SIZE]:
        if (type(ident) is not int or not 0<ident<=9223372036854775807 or not isinstance(start,datetime)
                or not isinstance(end,datetime) or as_stored_utc(end)<=as_stored_utc(start)):
            raise ValueError('Unsupported stored dashboard booking')
        aircraft=SimpleNamespace(registration=registration or 'Unavailable',display_name=' '.join(value for value in [make,model] if value) or 'Aircraft unavailable')
        name=' '.join(value for value in [first,last] if value) or email or 'Instructor unavailable'
        bookings.append(SimpleNamespace(id=ident,start_time=as_stored_utc(start),end_time=as_stored_utc(end),status=status,aircraft=aircraft,instructor=SimpleNamespace(full_name=name) if instructor_id is not None else None))
    cursor=None
    if len(rows)>_DASHBOARD_PAGE_SIZE:
        last=bookings[-1]
        cursor=_dashboard_serializer().dumps(dict(v=1,owner=str(current_user.id),cutoff=_dashboard_wire_time(cutoff),start=_dashboard_wire_time(last.start_time),id=str(last.id)))
        if len(cursor)>2048:raise ValueError('Unsupported dashboard cursor')
    return dict(upcoming_bookings=bookings,dashboard_metrics=metrics,dashboard_cutoff=_dashboard_wire_time(cutoff),dashboard_next=cursor)
