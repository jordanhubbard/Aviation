"""One bounded retained-library snapshot for private loading and basis selection."""
from __future__ import annotations
from contextlib import contextmanager
import sqlite3

from . import weight_balance_cohorts as cohorts
from .weight_balance_basis import PlanningBasis
from .weight_balance_catalog import CatalogUnavailable,InvalidRecord,RecordConflict,identifier,revision
from .weight_balance_sources import ReadLimits,VerificationExhausted,_Reader,_Admission,_library_read


@contextmanager
def _bounded_read(store,limits):
    with _library_read(store) as connection:
        connection.execute('PRAGMA query_only=ON')
        connection.execute('BEGIN')
        reader=_Reader(connection,limits)
        previous=connection.setlimit(sqlite3.SQLITE_LIMIT_LENGTH,limits.value_bytes)
        connection.set_progress_handler(reader.progress,reader.quantum)
        try:yield reader
        finally:
            connection.set_progress_handler(None,0)
            connection.setlimit(sqlite3.SQLITE_LIMIT_LENGTH,previous)


def capture_library_loading(store,catalog,mission_id,expected_revision,*,basis_mode='actual-tail',
        configuration_expected_revision=None,reference_id=None,reference_expected_revision=None,
        rate_record_id=None,rate_expected_revision=None,limits=None,fuel_phase='cruise',fuel_conditions=None,
        target=None,rate_policy='mission-inputs'):
    identifier(mission_id);revision(expected_revision)
    if not isinstance(basis_mode,str) or basis_mode not in {'actual-tail','empirical-mean','reference'}:
        raise InvalidRecord('An explicit loading basis mode is required')
    if configuration_expected_revision is not None:revision(configuration_expected_revision)
    if (reference_id is None)!=(reference_expected_revision is None):
        raise InvalidRecord('Reference identity and expected revision must be paired')
    if reference_id is not None:identifier(reference_id);revision(reference_expected_revision)
    if (basis_mode=='reference')!=(reference_id is not None):
        raise InvalidRecord('Only reference mode accepts and requires a selected reference')
    if (rate_record_id is None)!=(rate_expected_revision is None):
        raise InvalidRecord('Rate identity and expected revision must be paired')
    if rate_record_id is not None:identifier(rate_record_id);revision(rate_expected_revision)
    if not isinstance(fuel_phase,str) or fuel_phase not in {'cruise','climb','taxi','mixed','unspecified'}:
        raise InvalidRecord('A known cohort fuel phase is required')
    if fuel_conditions is not None and (not isinstance(fuel_conditions,str) or not fuel_conditions
            or fuel_conditions!=fuel_conditions.strip() or len(fuel_conditions)>256
            or any(ord(char)<32 or ord(char)==127 for char in fuel_conditions)):
        raise InvalidRecord('Cohort fuel conditions must be bounded trimmed text or null')
    limits=ReadLimits() if limits is None else limits
    if not isinstance(limits,ReadLimits):raise InvalidRecord('Explicit private read limits are required')
    if catalog.connect!=store.connection:raise InvalidRecord('The catalog must belong to the injected library Store')
    if target is not None:
        if (type(target) is not dict or set(target)!={'kind','id','expected_revision'}
                or not isinstance(target['kind'],str) or target['kind'] not in {'tail','configuration'}):
            raise InvalidRecord('An exact proposed target is required')
        identifier(target['id']);revision(target['expected_revision'])
        if (target['kind']=='tail')!=(basis_mode=='actual-tail'):
            raise InvalidRecord('The proposed target kind and loading basis disagree')
        if (target['kind']=='configuration' and configuration_expected_revision is not None
                and target['expected_revision']!=configuration_expected_revision):
            raise InvalidRecord('The proposed configuration revisions disagree')
    if not isinstance(rate_policy,str) or rate_policy not in {'mission-inputs','candidate-cruise-rate'}:
        raise InvalidRecord('An explicit candidate rate policy is required')
    if rate_policy!='mission-inputs' and target is None:
        raise InvalidRecord('Candidate rate selection requires a proposed target')
    with _bounded_read(store,limits) as reader:
        return _capture_loading_on_reader(store,catalog,reader,mission_id,expected_revision,basis_mode=basis_mode,
            configuration_expected_revision=configuration_expected_revision,reference_id=reference_id,
            reference_expected_revision=reference_expected_revision,rate_record_id=rate_record_id,
            rate_expected_revision=rate_expected_revision,fuel_phase=fuel_phase,fuel_conditions=fuel_conditions,
            target=target,rate_policy=rate_policy)


def _capture_loading_on_reader(store,catalog,reader,mission_id,expected_revision,*,basis_mode='actual-tail',
        configuration_expected_revision=None,reference_id=None,reference_expected_revision=None,
        rate_record_id=None,rate_expected_revision=None,fuel_phase='cruise',fuel_conditions=None,
        target=None,rate_policy='mission-inputs',mission_row=None):
    loading=None;config=None;source_target=None;tail_qualification=None
    def result(status,*,cohort=None,basis=None,missing=None):
        value=dict(status=status,snapshot=loading,cohort=cohort,planning_basis=basis,missing=missing or [],
            context_origin='proposed-target' if target is not None else 'saved-mission',source_target=source_target)
        if tail_qualification is not None:value['tail_source_qualification']=tail_qualification
        return value
    def incomplete(reason):
        snapshot=dict(complete=False,configuration_id=config['id'],catalog_revision=loading['catalog_revision'],reason=reason)
        value=cohorts.derive_cohort(snapshot,admit_source=lambda *args:None,admit_record=lambda *args:None,
            fuel_phase=fuel_phase,fuel_conditions=fuel_conditions)
        return dict(value,schema_version='aviation/wb-cohort@1',configuration_revision=config['revision'])
    try:
        if target is None:
            loading=catalog._loading_snapshot(reader,mission_id,expected_revision,
                rate_record_id=rate_record_id,rate_expected_revision=rate_expected_revision)
        else:
            loading,source_target=catalog._target_loading_snapshot(reader,mission_id,expected_revision,target,
                rate_record_id=rate_record_id,rate_expected_revision=rate_expected_revision,
                rate_policy=rate_policy,mission_row=mission_row)
        config=loading['context'].get('configuration')
        if configuration_expected_revision is not None:
            if config is None:raise InvalidRecord('A linked configuration is required for its expected revision')
            if config['revision']!=configuration_expected_revision:
                raise RecordConflict('The selected configuration changed before loading capture')
        data=loading['mission']['data']
        if basis_mode=='actual-tail':
            if data['calculation_mode']=='flight':
                from .weight_balance_tail_sources import _qualify
                tail_qualification=_qualify(store,catalog,reader,loading)
                if tail_qualification['status']!='admitted':
                    return result('insufficient-data',missing=tail_qualification['missing'])
            return result('captured')
        if data['calculation_mode']!='planning' or data['tail_id'] is not None or 'tail' in loading['context'] or loading['empty_record'] is not None:
            raise InvalidRecord('Estimated loading capture requires planning without an actual tail')
        if config is None:raise InvalidRecord('Estimated loading capture requires one linked configuration')
        if reference_id is not None:
            selected=catalog._normal(catalog._row(reader,reference_id))
            if selected['kind'] not in {'estimate','observation'}:
                raise InvalidRecord('An estimate or reference observation is required')
            if selected['revision']!=reference_expected_revision:
                raise RecordConflict('The selected reference changed before loading capture')
            if selected['data']['configuration_id']!=config['id']:
                raise InvalidRecord('The selected reference belongs to another configuration')
            if selected['data']['configuration_revision']!=config['revision']:
                raise RecordConflict('The selected reference configuration revision changed')
        snapshot=catalog._cohort_snapshot(reader,config['id'])
        admission=_Admission(store,catalog,reader,snapshot)
        try:
            value=cohorts.derive_cohort(snapshot,admit_source=admission.source,admit_record=admission.record,
                fuel_phase=fuel_phase,fuel_conditions=fuel_conditions)
            cohort=dict(value,schema_version='aviation/wb-cohort@1',configuration_revision=config['revision'])
            if cohort['status']=='indeterminate':
                return result('indeterminate',cohort=cohort,missing=['cohort-verification-incomplete'])
            if reference_id is not None and not any(row['id']==reference_id and row['revision']==reference_expected_revision for row in cohort['references']):
                return result('insufficient-data',cohort=cohort,missing=['selected-reference-not-admitted-or-independent'])
            basis=PlanningBasis(cohort,reference_id=reference_id,reference_revision=reference_expected_revision)
        except (ValueError,ArithmeticError) as error:
            raise CatalogUnavailable('Stored planning cohort cannot be qualified') from error
        return result('captured',cohort=cohort,basis=basis)
    except VerificationExhausted as error:
        if loading is None or config is None:
            raise CatalogUnavailable('Loading context binding verification exhausted') from error
        if basis_mode=='actual-tail':
            from .weight_balance_tail_sources import _result
            tail_qualification=_result('indeterminate',['source-verification-incomplete'])
            return result('indeterminate',missing=tail_qualification['missing'])
        return result('indeterminate',cohort=incomplete('library-verification:'+str(error)),
            missing=['cohort-verification-incomplete'])
