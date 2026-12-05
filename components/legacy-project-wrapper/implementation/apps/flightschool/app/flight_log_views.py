"""Readonly School flight-log pages; ownership supplied by authenticated callers."""
from flask import make_response, render_template, url_for
from sqlalchemy.exc import SQLAlchemyError
from app import db
from app.models import FlightLog
from app.flight_log_data import flight_log_id, flight_log_filters, flight_log_query, flight_log_record
from app.flight_log_numbers import flight_log_totals


def flight_log_response(body, status=200):
    response = make_response(body, status)
    response.headers['Cache-Control'] = 'no-store'
    response.headers['X-Content-Type-Options'] = 'nosniff'
    return response


def flight_log_page(template, **context):
    body = render_template(template, **context)
    if len(body.encode('utf-8')) > 131072:
        return flight_log_response('Flight logs are unavailable.', 503)
    return flight_log_response(body)


def flight_log_list(*, owner_id, admin=False):
    try:
        predicates, filters, before = flight_log_filters(owner_id=owner_id, admin=admin)
    except (ValueError, TypeError, OverflowError):
        return flight_log_response('Invalid flight-log filters or cursor.', 400)
    try:
        query = flight_log_query(predicates).order_by(FlightLog.id.desc())
        if before is not None: query = query.filter(FlightLog.id < before)
        rows = query.limit(21).all()
        logs = [flight_log_record(row) for row in rows[:20]]
        context = dict(logs=logs, next_before=logs[-1]['id'] if len(rows) > 20 else None, filters=filters)
        if not admin: context['totals'] = flight_log_totals(predicates)
        return flight_log_page('admin/flight_logs.html' if admin else 'auth/flight_logs.html', **context)
    except (SQLAlchemyError, ValueError, TypeError, OverflowError, UnicodeError):
        db.session.rollback()
        return flight_log_response('Flight logs are unavailable.', 503)


def flight_log_detail(log_id, *, owner_id, admin=False):
    try:
        ident = flight_log_id(log_id)
        predicates, filters, _ = flight_log_filters(owner_id=owner_id, admin=admin, detail=True)
    except (ValueError, TypeError, OverflowError):
        return flight_log_response('Invalid flight-log ID or filters.', 400)
    try:
        rows = flight_log_query(predicates, detail=True).filter(FlightLog.id == ident).limit(1).all()
        if not rows: return flight_log_response('Flight log not found.', 404)
        return flight_log_page('admin/flight_log_detail.html' if admin else 'auth/flight_log_detail.html',
                               log=flight_log_record(rows[0], detail=True), filters=filters)
    except (SQLAlchemyError, ValueError, TypeError, OverflowError, UnicodeError):
        db.session.rollback()
        return flight_log_response('Flight logs are unavailable.', 503)
