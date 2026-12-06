"""Private, source-admitted compatible-cohort statistics. No IO or flight grant.

The mandatory admission callback belongs to the existing document/source boundary.
This module does not treat catalog review metadata as proof of document identity.
"""
from __future__ import annotations

from copy import deepcopy
from dataclasses import dataclass
import hashlib
import json
import math
import re
import statistics

from aviation.weight_balance import resolve_empty_condition
from .weight_balance_catalog import identifier, revision
from .weight_balance_models import validate_record, utc_timestamp


@dataclass(frozen=True)
class SourceAdmission:
    accepted: bool
    identity: str | None
    reason: str
    exhausted: bool = False

    def __post_init__(self):
        if (type(self.accepted) is not bool or type(self.exhausted) is not bool
                or (self.exhausted and (self.accepted or self.identity is not None))
                or not isinstance(self.reason, str)
                or not self.reason.strip() or len(self.reason) > 256
                or (self.identity is not None and (not isinstance(self.identity, str)
                    or not re.fullmatch(r'[0-9a-f]{64}', self.identity)))
                or (self.accepted and self.identity is None)):
            raise ValueError('Source admission needs an explicit outcome and bound evidence identity')


def _condition(data):
    position = data.get('empty_position')
    if data.get('empty_weight_lb') is None or position is None:
        return None
    key = 'arm' if position['kind'] == 'arm' else 'moment'
    value = position['arm_in'] if key == 'arm' else position['moment_lb_in']
    return resolve_empty_condition(data['empty_weight_lb'], {key: value})


def _summary(values):
    result = dict(count=len(values), mean=statistics.mean(values) if values else None,
                  minimum=min(values) if values else None, maximum=max(values) if values else None,
                  sample_stddev=statistics.stdev(values) if len(values) >= 2 else None)
    if any(value is not None and not math.isfinite(value) for value in result.values()):
        raise ValueError('Cohort statistics must remain finite')
    return result


def _identity_groups(token_sets):
    parents=list(range(len(token_sets)));owners={}
    def root(index):
        while parents[index]!=index:
            parents[index]=parents[parents[index]];index=parents[index]
        return index
    for index,tokens in enumerate(token_sets):
        for token in sorted(tokens):
            if token in owners:parents[root(index)]=root(owners[token])
            owners[token]=index
    groups={}
    for index in range(len(token_sets)):groups.setdefault(root(index),[]).append(index)
    return list(groups.values())


def _source_locations(source, basis=None):
    # Both identities matter: custom lineage labels must not hide identical
    # retained bytes; rescans linked by lineage remain the same source location.
    return {
        json.dumps([basis,kind,value,source['page'],source['section']],separators=(',',':'))
        for kind,value in [('document',source['document_sha256']),('lineage',source['lineage_id'])]
        if value
    }


def derive_cohort(snapshot, *, admit_source, admit_record=None, fuel_phase='cruise', fuel_conditions=None):
    """Derive a planning-only estimate from one Catalog.cohort_snapshot.

    admit_source(source_row, observation_or_estimate_row, configuration_row) must
    independently verify permitted source use, document/index identity and exact
    applicability. Its accepted identity binds that decision's external state.
    An exhausted typed admission stops the whole derivation, never excludes just
    that observation. Raises for invalid snapshots; indeterminate for bounded ones.
    """
    if not callable(admit_source):
        raise ValueError('An explicit source-admission boundary is required')
    if admit_record is not None and not callable(admit_record):
        raise ValueError('Record admission must be an explicit callable')
    if fuel_phase not in {'cruise', 'climb', 'taxi', 'mixed', 'unspecified'}:
        raise ValueError('A known fuel phase is required')
    if fuel_conditions is not None and (not isinstance(fuel_conditions, str) or not fuel_conditions.strip() or len(fuel_conditions)>256):
        raise ValueError('Fuel conditions must be an explicit bounded value or null')
    if not isinstance(snapshot, dict) or type(snapshot.get('complete')) is not bool:
        raise ValueError('A bounded catalog snapshot is required')
    identifier(snapshot.get('configuration_id'))
    generation = snapshot.get('catalog_revision')
    if type(generation) is not int or not 0 <= generation <= 2**63-1:
        raise ValueError('A catalog generation is required')
    result = dict(status='insufficient-data', planning_only=True,
                  configuration_id=snapshot['configuration_id'], catalog_revision=generation,
                  empirical_sample_count=0, representative=None,
                  empty_weight_lb=_summary([]), empty_moment_lb_in=_summary([]),
                  paired_sample_covariance=None, fuel_burn_gph=_summary([]),
                  fuel_phase=fuel_phase, fuel_conditions=fuel_conditions,
                  contributors=dict(empty=[],fuel=[]), observation_dates=dict(empty=dict(first=None,last=None),fuel=dict(first=None,last=None)), references=[], exclusions=[],
                  warnings=[], source_admissions=[], fingerprint=None)
    if admit_record is not None:result['record_admissions']=[]
    def limited(reason):
        result.update(status='indeterminate', empirical_sample_count=0, representative=None,
                      empty_weight_lb=_summary([]),empty_moment_lb_in=_summary([]),
                      paired_sample_covariance=None,fuel_burn_gph=_summary([]),
                      contributors=dict(empty=[],fuel=[]),observation_dates=dict(empty=dict(first=None,last=None),fuel=dict(first=None,last=None)),references=[],exclusions=[],
                      warnings=[reason],source_admissions=[],fingerprint=None)
        if admit_record is not None:result['record_admissions']=[]
        return result

    if not snapshot['complete']:
        result.update(status='indeterminate', warnings=['incomplete-snapshot:'+str(snapshot.get('reason'))])
        return result
    raw = snapshot.get('records')
    if not isinstance(raw,list) or not 1 <= len(raw) <= 4096:
        raise ValueError('A complete bounded record list is required')
    records = {}
    byte_count = 0
    for row in raw:
        if not isinstance(row,dict) or set(row) != {'id','kind','revision','data','created_at','updated_at'}:
            raise ValueError('Invalid cohort record shape')
        key=identifier(row['id']);revision(row['revision'])
        if key in records:
            raise ValueError('Duplicate cohort record identity')
        utc_timestamp(row['created_at']);utc_timestamp(row['updated_at'])
        normalized = validate_record(row['kind'], row['data'])
        byte_count += len(json.dumps(row,ensure_ascii=False,allow_nan=False).encode('utf-8'))
        if byte_count > 4194304:
            raise ValueError('Cohort snapshot exceeds byte bound')
        records[key] = dict(row,data=normalized)
    config = records.get(snapshot['configuration_id'])
    if config is None or config['kind']!='configuration':
        raise ValueError('Snapshot configuration is missing')
    data=config['data']

    def exclude(row, field, reason):
        result['exclusions'].append(dict(id=row['id'], revision=row['revision'], field=field, reason=reason))

    def compatible(row):
        value=row['data']
        if value['configuration_revision'] != config['revision']:
            return 'configuration-revision-mismatch'
        if data['state']!='reviewed':
            return 'configuration-not-reviewed'
        if data.get('datum_id') is None or value.get('datum_id')!=data['datum_id']:
            return 'datum-missing-or-mismatch'
        if (data['empty_weight_convention']=='unknown'
                or value['empty_weight_convention']!=data['empty_weight_convention']):
            return 'empty-weight-convention-missing-or-mismatch'
        if value['state']!='reviewed':
            return 'observation-or-estimate-not-reviewed'
        if row['kind']=='observation':
            if value.get('tail_id'):
                tail=records.get(value['tail_id'])
                if tail is None or tail['kind']!='tail':
                    return 'tail-reference-missing'
                if value['airframe_context']=='current' and (tail['data']['configuration_id']!=config['id']
                        or tail['data']['configuration_revision']!=config['revision']):
                    return 'tail-current-configuration-mismatch'
                if value.get('empty_record_id'):
                    empty=records.get(value['empty_record_id'])
                    if (empty is None or empty['kind']!='empty_record'
                            or empty['data']['tail_id']!=tail['id']
                            or empty['data']['configuration_id']!=config['id']
                            or empty['data']['configuration_revision']!=config['revision']
                            or empty['data']['state']!='reviewed'
                            or empty['data']['datum_id']!=data['datum_id']
                            or empty['data']['empty_weight_convention']!=data['empty_weight_convention']
                            or _condition(empty['data']) is None
                            or _condition(empty['data'])!=_condition(value)):
                        return 'empty-record-binding-mismatch'
        return None

    def admitted(row):
        value=row['data']
        ids=set(value['source_ids'])|set(data['source_ids'])
        if row['kind']=='observation':ids.add(value['source_id'])
        if value.get('empty_record_id') in records:
            ids.update(records[value['empty_record_id']]['data']['source_ids'])
        if not ids and not (row['kind']=='estimate' and value['basis']=='manual-assumption'):
            return 'source-missing'
        for key in sorted(ids):
            source=records.get(key)
            if source is None or source['kind']!='source':return 'source-reference-missing'
            if source['data']['state']!='reviewed':return 'source-not-reviewed'
            if source['data']['registrations']:
                tail=records.get(value.get('tail_id'))
                if tail is None or tail['kind']!='tail' or tail['data']['registration'] not in source['data']['registrations']:
                    return 'source-registration-mismatch'
            if len(result['source_admissions']) >= 4096:return 'source-admission-budget-exhausted'
            verdict=admit_source(deepcopy(source),deepcopy(row),deepcopy(config))
            if not isinstance(verdict,SourceAdmission):
                raise ValueError('Source admission returned no typed evidence outcome')
            if verdict.exhausted:
                return 'source-admission-work-exhausted:'+verdict.reason
            result['source_admissions'].append(dict(source_id=key,record_id=row['id'],accepted=verdict.accepted,
                                                     identity=verdict.identity,reason=verdict.reason))
            if not verdict.accepted:return 'source-admission-refused:'+verdict.reason
        return None

    candidates=[]
    for row in sorted(records.values(),key=lambda r:r['id']):
        if row['kind'] not in {'observation','estimate'} or row['data']['configuration_id']!=config['id']:continue
        reason=None
        if admit_record is not None:
            verdict=admit_record(deepcopy(row),deepcopy(config))
            if not isinstance(verdict,SourceAdmission):
                raise ValueError('Record admission returned no typed evidence outcome')
            if verdict.exhausted:return limited('record-admission-work-exhausted:'+verdict.reason)
            result['record_admissions'].append(dict(record_id=row['id'],accepted=verdict.accepted,
                                                    identity=verdict.identity,reason=verdict.reason))
            if not verdict.accepted:reason='record-admission-refused:'+verdict.reason
        if reason is None:reason=compatible(row)
        if reason is None:reason=admitted(row)
        if reason=='source-admission-budget-exhausted' or (reason and reason.startswith('source-admission-work-exhausted:')):
            return limited(reason)
        if reason:
            exclude(row,'all',reason);continue
        value=row['data'];condition=_condition(value)
        if row['kind']=='estimate' or value['sample_class'] in {'published-typical','handbook-example','manual-assumption'}:
            result['references'].append(dict(id=row['id'],revision=row['revision'],
                basis=value['basis'] if row['kind']=='estimate' else value['sample_class'],
                condition=condition, fuel_burn_gph=value['fuel_burn_gph'],fuel_phase=value['fuel_burn_phase'],
                fuel_conditions=value['fuel_burn_conditions'], source_ids=value['source_ids']+
                ([value['source_id']] if row['kind']=='observation' else [])))
            continue
        if value['sample_class']!='measured-aircraft' or value['observed_on'] is None:
            exclude(row,'all','measured-dated-airframe-required');continue
        tokens=set()
        if value['tail_id']:tokens.add('tail:'+value['tail_id'])
        if value['independent_sample_id']:tokens.add('sample:'+value['independent_sample_id'])
        primary=records[value['source_id']]['data']
        if primary['source_kind']!='manual-entry' or primary['document_sha256']:
            tokens.update('source-location:'+token for token in _source_locations(primary))
        if not tokens:
            exclude(row,'all','independent-airframe-identity-missing');continue
        candidates.append(dict(row=row,condition=condition,tokens=tokens))

    # Copied handbook/reference locations are one choice, never independent
    # empirical observations. Conflicting copies remain reviewable exclusions.
    references=result['references'];reference_tokens=[]
    for reference in references:
        row=records[reference['id']];value=row['data']
        source=records[value['source_id']]['data'] if row['kind']=='observation' else None
        reference_tokens.append(_source_locations(source,reference['basis']) if source else set())
    result['references']=[]
    for indices in _identity_groups(reference_tokens):
        group=[references[index] for index in indices]
        signatures={json.dumps([ref['condition'],ref['fuel_burn_gph'],ref['fuel_phase'],ref['fuel_conditions']],sort_keys=True) for ref in group}
        if len(signatures)>1:
            for ref in group:exclude(records[ref['id']],'reference','conflicting-copied-source-reference')
        else:
            first=min(group,key=lambda ref:ref['id'])
            first['aliases']=[dict(id=ref['id'],revision=ref['revision']) for ref in group if ref is not first]
            first['source_ids']=sorted({key for ref in group for key in ref['source_ids']})
            result['references'].append(first)
    result['references'].sort(key=lambda ref:ref['id'])

    # Union overlapping identities transitively, not just adjacent duplicates.
    groups={index:[candidates[item] for item in indices]
            for index,indices in enumerate(_identity_groups([row['tokens'] for row in candidates]))}

    def choose(group,field):
        eligible=[]
        for candidate in group:
            row=candidate['row'];value=row['data']
            if field=='empty':
                valid=candidate['condition'] is not None
                reason='missing-paired-empty-condition'
            else:
                valid=value['fuel_burn_gph'] is not None and value['fuel_burn_phase']==fuel_phase and value['fuel_burn_conditions']==fuel_conditions
                reason='missing-or-incompatible-fuel-rate'
            if valid:eligible.append(candidate)
            else:exclude(row,field,reason)
        if not eligible:return None
        latest=max(c['row']['data']['observed_on'] for c in eligible)
        recent=[c for c in eligible if c['row']['data']['observed_on']==latest]
        signatures={(c['condition']['weight'],c['condition']['moment']) if field=='empty'
                    else c['row']['data']['fuel_burn_gph'] for c in recent}
        if len(signatures)>1:
            for candidate in eligible:exclude(candidate['row'],field,'conflicting-latest-independent-sample')
            return None
        selected=min(recent,key=lambda c:c['row']['id'])
        for candidate in eligible:
            if candidate is not selected:exclude(candidate['row'],field,'duplicate-or-older-independent-sample')
        row=selected['row']
        result['contributors'][field].append(dict(id=row['id'],revision=row['revision'],observed_on=latest,
                                                   source_id=row['data']['source_id']))
        return selected

    pairs=[];rates=[]
    for group in groups.values():
        empty=choose(group,'empty');fuel=choose(group,'fuel')
        if empty is not None:pairs.append(empty['condition'])
        if fuel is not None:rates.append(fuel['row']['data']['fuel_burn_gph'])
    weights=[p['weight'] for p in pairs];moments=[p['moment'] for p in pairs]
    result.update(empirical_sample_count=len(pairs),empty_weight_lb=_summary(weights),
                  empty_moment_lb_in=_summary(moments),fuel_burn_gph=_summary(rates))
    if pairs:
        result['status']='empirical-mean'
        result['representative']=resolve_empty_condition(result['empty_weight_lb']['mean'],{'moment':result['empty_moment_lb_in']['mean']})
        if len(pairs)>1:
            covariance=statistics.covariance(weights,moments)
            if not math.isfinite(covariance):raise ValueError('Nonfinite paired covariance')
            result['paired_sample_covariance']=covariance
        else:result['warnings'].append('single-observation-does-not-establish-sample-dispersion')
    elif result['references']:
        result['status']='references-available'
    result['warnings'].append('observed-compatible-cohort-not-population-confidence-or-flight-approval')
    for key in result['contributors']:result['contributors'][key].sort(key=lambda r:r['id'])
    for field in ('empty','fuel'):
        dates=[row['observed_on'] for row in result['contributors'][field]]
        result.setdefault('observation_dates',{})[field]=dict(first=min(dates) if dates else None,last=max(dates) if dates else None)
    result['exclusions'].sort(key=lambda r:(r['id'],r['field'],r['reason']))
    identity=dict(schema='aviation/wb-cohort@1',configuration_id=config['id'],catalog_revision=generation,
                  records=sorted(records.values(),key=lambda r:r['id']),fuel_phase=fuel_phase,
                  fuel_conditions=fuel_conditions,admissions=result['source_admissions'])
    if admit_record is not None:identity['record_admissions']=result['record_admissions']
    result['fingerprint']=hashlib.sha256(json.dumps(identity,sort_keys=True,separators=(',',':'),allow_nan=False).encode()).hexdigest()
    if len(json.dumps(result,ensure_ascii=False,allow_nan=False).encode('utf-8'))>2097152:
        return limited('derived-result-byte-limit')
    return result
