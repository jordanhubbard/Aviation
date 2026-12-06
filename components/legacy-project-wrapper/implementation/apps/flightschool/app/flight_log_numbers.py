"""Private complete-history aggregates; no binary-to-number or partial totals."""
from decimal import Decimal, InvalidOperation
from sqlalchemy import case, cast, String, Float, BigInteger, func, and_
from app import db
from app.models import FlightLog

HOUR_FIELDS = (
    ('ground_instruction', 'Ground instruction hours'), ('dual_received', 'Dual received hours'),
    ('pic_time', 'PIC hours'), ('sic_time', 'SIC hours'), ('cross_country', 'Cross-country hours'),
    ('night', 'Night hours'), ('actual_instrument', 'Actual instrument hours'),
    ('simulated_instrument', 'Simulated instrument hours'), ('hood_time', 'Hood hours'))
COUNT_FIELDS = (('landings_day', 'Day landings'), ('landings_night', 'Night landings'),
                ('approaches', 'Approaches'), ('holds', 'Holds'))


def bounded_numeric_scalar(expression):
    value = cast(expression, String)
    return case((func.length(value) <= 96, func.substr(value, 1, 96)), else_=None)


def flight_log_totals(predicates, fields=HOUR_FIELDS + COUNT_FIELDS):
    """One bounded aggregate result; scan cost depends on history and database."""
    rows = func.count(FlightLog.id)
    columns = [rows]
    integers = {name for name, _ in COUNT_FIELDS}
    for name, _ in fields:
        value = getattr(FlightLog, name)
        present = func.count(value)
        eligible = func.count(case((value == cast(value, BigInteger if name in integers else Float), FlightLog.id), else_=None))
        complete = and_(rows == present, rows == eligible)
        # Native Float SUM avoids SQLite integer overflow. Integer totals are only
        # admitted strictly below 2**53, where nonnegative integral inputs sum exactly.
        total = func.sum(cast(value, Float)) if name in integers else func.sum(value)
        columns.extend([present, eligible,
            case((complete, bounded_numeric_scalar(func.min(value))), else_=None),
            case((complete, bounded_numeric_scalar(func.max(value))), else_=None),
            case((complete, total if name in integers else bounded_numeric_scalar(total)), else_=None)])
    values = db.session.query(*columns).filter(*predicates).one()
    count = values[0]
    if type(count) is not int or not 0 <= count <= 9223372036854775807:
        raise ValueError('Unsupported flight-log aggregate')
    totals = []
    for offset, (name, label) in enumerate(fields):
        known, numeric, minimum, maximum, total = values[1 + offset * 5:6 + offset * 5]
        if (type(known) is not int or not 0 <= known <= count or type(numeric) is not int
                or not 0 <= numeric <= known):
            raise ValueError('Unsupported flight-log aggregate')
        displayed = ('0' if name in integers else '0.0') if count == 0 else None
        if count and known == numeric == count:
            try:
                extrema = [Decimal(v) if isinstance(v, str) and len(v) <= 96 else None for v in [minimum, maximum]]
                number = Decimal(total) if name in integers and type(total) is float else Decimal(total) if isinstance(total, str) and len(total) <= 96 else None
                if all(v is not None and v.is_finite() and v >= 0 for v in extrema + [number]):
                    if name in integers:
                        if all(v == v.to_integral_value() for v in extrema + [number]) and number < 2**53:
                            displayed = str(int(number))
                    else:
                        displayed = format(number, '.1f') if number < 1000000 else format(number, '.6g')
                    if displayed is not None and len(displayed) > 32:
                        displayed = None
            except (InvalidOperation, ValueError, OverflowError):
                pass
        totals.append(dict(name=name, label=label, value=displayed))
    return dict(log_count=str(count), categories=totals)
