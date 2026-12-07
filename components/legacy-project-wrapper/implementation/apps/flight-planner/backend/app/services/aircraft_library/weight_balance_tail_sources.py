"""Private coherent actual-tail source qualification, never flight approval."""
from __future__ import annotations

from . import weight_balance_reviews as reviews
from .weight_balance_catalog import CatalogUnavailable, InvalidRecord, identifier, revision
from .weight_balance_context import _bounded_read
from .weight_balance_sources import ReadLimits, VerificationExhausted, _Admission


def capture_qualified_tail_loading(store, catalog, mission_id, expected_revision, *,
        rate_record_id=None, rate_expected_revision=None, limits=None):
    """Read actual loading and fresh retained-source decisions in one snapshot.

    No numeric result, estimate, flight approval, factory, provider or writer.
    """
    identifier(mission_id)
    revision(expected_revision)
    if (rate_record_id is None) != (rate_expected_revision is None):
        raise InvalidRecord('Rate identity and expected revision must be paired')
    if rate_record_id is not None:
        identifier(rate_record_id)
        revision(rate_expected_revision)
    limits = ReadLimits() if limits is None else limits
    if not isinstance(limits, ReadLimits):
        raise InvalidRecord('Explicit private read limits are required')
    if catalog.connect != store.connection:
        raise InvalidRecord('The catalog must belong to the injected library Store')
    loading = None
    with _bounded_read(store, limits) as reader:
        try:
            loading = catalog._loading_snapshot(reader, mission_id, expected_revision,
                rate_record_id=rate_record_id, rate_expected_revision=rate_expected_revision)
            qualification = _qualify(store, catalog, reader, loading)
            return dict(status='captured' if qualification['status'] == 'admitted' else 'insufficient-data',
                        snapshot=loading, qualification=qualification)
        except VerificationExhausted as error:
            if loading is None:
                raise CatalogUnavailable('Actual loading binding verification exhausted') from error
            return dict(status='indeterminate', snapshot=loading,
                        qualification=_result('indeterminate', ['source-verification-incomplete']))


def _result(status, missing, *, records=None, sources=None, fingerprint=None):
    return dict(status=status, missing=missing, records=records or [],
                sources=sources or [], fingerprint=fingerprint,
                flight_approval=False, independent_value_verification=False)


def _qualify(store, catalog, reader, loading):
    context = loading['context']
    config, tail, empty = context.get('configuration'), context.get('tail'), loading['empty_record']
    missing = []
    if config is None:
        missing.append('configuration')
    if tail is None:
        missing.append('specific-tail')
    if empty is None:
        missing.append('current-tail-empty-record')
    if missing:
        return _result('refused', missing)
    if (tail['data']['current_empty_record_id'] != empty['id']
            or empty['data']['tail_id'] != tail['id']
            or tail['data']['configuration_id'] != config['id']
            or tail['data']['configuration_revision'] != config['revision']
            or empty['data']['configuration_id'] != config['id']
            or empty['data']['configuration_revision'] != config['revision']):
        return _result('refused', ['tail-empty-configuration-binding'])
    if empty['data']['measured_on'] is None:
        missing.append('empty-record-measurement-date')
    if empty['data']['equipment_revision'] is None:
        missing.append('empty-record-equipment-revision')
    required = [config, tail, empty]
    rate = loading['rate_record']
    if rate is not None and all(rate['id'] != row['id'] for row in required):
        required.append(rate)
    sources = {}
    for row in required:
        keys = row['data']['source_ids']
        if row['kind'] in {'configuration', 'empty_record'} and not keys:
            missing.append('retained-sources-required:' + row['kind'])
        for key in keys:
            if key not in sources:
                source = catalog._normal(catalog._row(reader, key))
                if source['kind'] != 'source':
                    raise InvalidRecord('An actual loading source must be a source record')
                sources[key] = source
    if rate is not None and rate['data']['fuel_burn_source_id'] is None:
        missing.append('selected-rate-source-required')
    admission = _Admission(store, catalog, reader,
        dict(records=[*context.values(), empty, *sources.values()]))
    record_bindings = []
    for row in required:
        receipt = admission.receipt(row)
        if receipt is None:
            missing.append('current-issued-review-required:' + row['kind'])
        else:
            record_bindings.append(dict(id=row['id'], kind=row['kind'],
                                        revision=row['revision'], receipt=receipt))
    source_bindings = []
    # An empty row carries the exact tail context for every applicability check.
    for row in required:
        for key in row['data']['source_ids']:
            source = sources[key]
            decision = admission.source(source, empty, config)
            if not decision.accepted:
                missing.append('source:' + row['kind'] + ':' + key + ':' + decision.reason)
                continue
            if row['kind'] == 'empty_record':
                _, metadata, _ = admission.document(source)
                if (source['data']['source_kind'] != 'aircraft-document'
                        or metadata.get('scope') != 'aircraft'
                        or tail['data']['registration'] not in metadata.get('tails', [])):
                    missing.append('aircraft-specific-empty-source-required:' + key)
                    continue
            source_bindings.append(dict(record_id=row['id'], source_id=key,
                                        source_revision=source['revision'], fingerprint=decision.identity))
    if missing:
        return _result('refused', list(dict.fromkeys(missing)))
    fingerprint = reviews.digest(dict(catalog_revision=loading['catalog_revision'],
        mission={key:loading['mission'][key] for key in ('id', 'revision')},
        records=record_bindings, sources=source_bindings))
    return _result('admitted', [], records=record_bindings,
                   sources=source_bindings, fingerprint=fingerprint)
