"""Immutable admitted-cohort snapshot selection for private planning arithmetic."""
from __future__ import annotations
from dataclasses import dataclass
import json

from aviation.weight_balance import resolve_empty_condition
from .weight_balance_catalog import identifier, revision
from .weight_balance_models import CohortPreview


@dataclass(frozen=True,init=False)
class PlanningBasis:
    _encoded: str
    reference_id: str | None
    reference_revision: int | None

    def __init__(self,cohort,*,reference_id=None,reference_revision=None):
        if type(cohort) is not dict:raise ValueError('A closed admitted cohort preview is required')
        if len(json.dumps(cohort,allow_nan=False).encode('utf-8'))>2097152:
            raise ValueError('Planning basis exceeds the cohort response bound')
        value=CohortPreview.model_validate(cohort).model_dump(mode='json')
        if (reference_id is None)!=(reference_revision is None):
            raise ValueError('An explicit reference identity and revision must be paired')
        if reference_id is not None:identifier(reference_id);revision(reference_revision)
        selected=[row for row in value['references'] if row['id']==reference_id] if reference_id is not None else []
        if reference_id is not None and (len(selected)!=1 or selected[0]['revision']!=reference_revision):
            raise ValueError('The selected planning reference changed or is absent')
        if value['status']=='empirical-mean':
            count=value['empirical_sample_count'];condition=value['representative']
            if (not count or condition is None or value['fingerprint'] is None
                    or len(value['contributors']['empty'])!=count
                    or len({row['id'] for row in value['contributors']['empty']})!=count):
                raise ValueError('A coherent paired empirical cohort is required')
            for field in ['empty_weight_lb','empty_moment_lb_in']:
                stats=value[field]
                if (stats['count']!=count or stats['mean'] is None or stats['minimum'] is None or stats['maximum'] is None
                        or not stats['minimum']<=stats['mean']<=stats['maximum']
                        or (count==1 and stats['sample_stddev'] is not None)
                        or (count>1 and stats['sample_stddev'] is None)):
                    raise ValueError('Cohort count and paired statistics disagree')
            expected=resolve_empty_condition(value['empty_weight_lb']['mean'],dict(moment=value['empty_moment_lb_in']['mean']))
            if (expected!=condition or (count==1 and value['paired_sample_covariance'] is not None)
                    or (count>1 and value['paired_sample_covariance'] is None)):
                raise ValueError('The representative is not the paired mass/moment mean')
        elif value['representative'] is not None or value['empirical_sample_count']!=0:
            raise ValueError('An unavailable mean cannot carry a representative')
        if selected:
            if value['status']=='indeterminate' or value['fingerprint'] is None:
                raise ValueError('A planning reference needs a complete admitted cohort')
            condition=selected[0]['condition']
            if condition is not None and resolve_empty_condition(condition['weight'],dict(moment=condition['moment']))!=condition:
                raise ValueError('A planning reference condition must be coherent')
        chosen=selected or (value['contributors']['empty'] if value['status']=='empirical-mean' else [])
        for row in chosen:
            admissions=[entry for entry in value['record_admissions'] if entry['record_id']==row['id']]
            if len(admissions)!=1 or not admissions[0]['accepted'] or admissions[0]['identity'] is None:
                raise ValueError('Selected planning values need current issued record admission')
            sources=row['source_ids'] if selected else [row['source_id']]
            for source in sources:
                evidence=[entry for entry in value['source_admissions'] if entry['record_id']==row['id'] and entry['source_id']==source]
                if len(evidence)!=1 or not evidence[0]['accepted'] or evidence[0]['identity'] is None:
                    raise ValueError('Selected planning values need retained source admission')
            if any(not entry['accepted'] or entry['identity'] is None for entry in value['source_admissions'] if entry['record_id']==row['id']):
                raise ValueError('A refused source cannot support the selected planning values')
        object.__setattr__(self,'_encoded',json.dumps(value,sort_keys=True,separators=(',',':'),allow_nan=False))
        object.__setattr__(self,'reference_id',reference_id)
        object.__setattr__(self,'reference_revision',reference_revision)

    def resolve(self,configuration,catalog_revision):
        value=json.loads(self._encoded)
        if (configuration['kind']!='configuration' or configuration['id']!=value['configuration_id']
                or configuration['revision']!=value['configuration_revision'] or catalog_revision!=value['catalog_revision']):
            raise ValueError('The planning basis configuration or catalog generation changed')
        chosen=next((row for row in value['references'] if row['id']==self.reference_id),None)
        condition=chosen['condition'] if chosen is not None else value['representative']
        basis=chosen['basis'] if chosen is not None else 'compatible-cohort-mean'
        metadata=dict(kind=basis,planning_only=True,configuration_id=value['configuration_id'],
            configuration_revision=value['configuration_revision'],catalog_revision=value['catalog_revision'],
            fingerprint=value['fingerprint'],empirical_sample_count=0 if chosen else value['empirical_sample_count'],
            condition=condition)
        if chosen is not None:
            metadata['reference']=chosen
        else:
            metadata.update(empty_weight_lb=value['empty_weight_lb'],empty_moment_lb_in=value['empty_moment_lb_in'],
                paired_sample_covariance=value['paired_sample_covariance'],contributors=value['contributors']['empty'],
                observation_dates=value['observation_dates']['empty'],population_confidence_established=False)
        return dict(data_basis=basis,condition=condition,metadata=metadata,
            missing=[] if condition is not None else ['selected-reference-empty-condition' if chosen else 'admitted-compatible-cohort-mean'],
            indeterminate=value['status']=='indeterminate')
