"""Render/check SDK wire types from the owning Planner W&B models, without IO providers."""
from __future__ import annotations

import argparse
import hashlib
import importlib
import json
import re
from pathlib import Path
import sys
import types



def typescript_json(value):
    """Preserve JSON.parse's binary64 conversion explicitly for large integer bounds."""
    text = json.dumps(value, indent=2, allow_nan=False)
    token = re.compile(r'"(?:\\.|[^"\\])*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?')

    def render_token(match):
        literal = match.group(0)
        if literal.startswith('"') or any(char in literal for char in '.eE'):
            return literal
        if abs(int(literal)) > 9007199254740991:
            return 'Number(' + json.dumps(literal) + ')'
        return literal

    return token.sub(render_token, text)


def render():
    implementation=Path(__file__).resolve().parents[3]
    root=implementation/'apps/flight-planner/backend/app/services/aircraft_library'
    package=types.ModuleType('_wb_schema_types');package.__path__=[str(root)]
    sys.modules[package.__name__]=package
    module=importlib.import_module(package.__name__+'.weight_balance_models')
    calculation=importlib.import_module(package.__name__+'.weight_balance_calculation_models')
    reverse=importlib.import_module(package.__name__+'.weight_balance_reverse_models')
    discovery=importlib.import_module(package.__name__+'.weight_balance_discovery_models')
    candidates=importlib.import_module(package.__name__+'.weight_balance_candidate_models')
    candidate_roots=[candidates.CandidatePreviewRequest,candidates.CandidatePreview]
    discovery_roots=[discovery.SourceDiscoveryInput,discovery.SourceDiscoveryJobRequest,discovery.SourceDiscoveryPlan,discovery.SourceDiscoveryJob,discovery.SourceDiscoveryJobPage]
    models=module.RECORD_MODELS
    fuel_schema=module.MissionFuelPreview.model_json_schema()
    review_schemas={'request':module.RecordReviewRequest.model_json_schema(),'history':module.RecordReviewPage.model_json_schema()}
    schemas={kind:model.model_json_schema() for kind,model in models.items()}
    canonical=json.dumps(schemas,sort_keys=True,separators=(',',':'),allow_nan=False)
    digest=hashlib.sha256(canonical.encode()).hexdigest()
    definitions={}
    for model in [*models.values(),module.MissionFuelPreview,module.RecordReviewRequest,module.RecordReviewPage,module.ReviewCandidate,module.CohortPreview,calculation.CalculationRequest,calculation.CalculationReport,reverse.MissionSearchRequest,reverse.MissionSearchPage,*discovery_roots,*candidate_roots]:
        schema=model.model_json_schema()
        for name,definition in {**schema.get('$defs',{}),model.__name__:{k:v for k,v in schema.items() if k!='$defs'}}.items():
            if name in definitions and definitions[name]!=definition:
                raise ValueError('Ambiguous W&B schema definition: '+name)
            definitions[name]=definition

    def convert(value):
        if '$ref' in value:return 'WB'+value['$ref'].rsplit('/',1)[-1]
        if 'const' in value:return json.dumps(value['const'])
        if 'enum' in value:return ' | '.join(json.dumps(item) for item in value['enum'])
        for key in ['anyOf','oneOf']:
            if key in value:return ' | '.join('('+convert(item)+')' for item in value[key])
        kind=value.get('type')
        if kind in ['number','integer']:return 'number'
        if kind=='boolean':return 'boolean'
        if kind=='string':return 'string'
        if kind=='null':return 'null'
        if kind=='array':return '('+convert(value.get('items',{}))+')[]'
        if kind=='object':
            properties=value.get('properties',{});required=set(value.get('required',[]))
            if not properties:
                extra=value.get('additionalProperties',True)
                patterns=value.get('patternProperties',{})
                if patterns:
                    types={convert(item) for item in patterns.values()}
                    if len(types)!=1 or extra is not False:
                        raise ValueError('Unsupported heterogeneous or open patterned map schema')
                    return 'Record<string, '+next(iter(types))+'>'
                return 'Record<string, '+(convert(extra) if isinstance(extra,dict) else 'unknown' if extra else 'never')+'>'
            return '{ '+' '.join(json.dumps(key)+('' if key in required else '?')+': '+convert(item)+';' for key,item in properties.items())+' }'
        if not value:return 'unknown'
        raise ValueError('Unsupported W&B wire schema: '+str(value.get('title',kind)))

    text='''/** Wire types from Planner's authoritative W&B JSON models.
 * Numeric bounds, units and refinements remain explicit in the discovered schema.
 * Regenerate against the owning model schema and qualify the digest on changes.
 */
'''+f'export const WB_RECORD_SCHEMA_DIGEST = "{digest}";\n'
    for name,schema in sorted(definitions.items()):text+=f'export type WB{name} = {convert(schema)};\n'
    text+='export interface WBDataByKind {\n'+''.join(f'  {json.dumps(kind)}: WB{model.__name__};\n' for kind,model in models.items())+'}\n'
    text+='''export type WBKind = keyof WBDataByKind;
export type WBStoredRecord<K extends WBKind = WBKind> = K extends WBKind ? {
  id: string; kind: K; data: WBDataByKind[K]; revision: number; created_at: string; updated_at: string; review_status?: 'none' | 'unbound' | 'current' | 'stale';
} : never;
export type WBCurrentRecord<K extends WBKind = WBKind> = WBStoredRecord<K> & { catalog_revision: number; review_candidate?: WBReviewCandidate };
export interface WBRecordPage<K extends WBKind = WBKind> {
  items: WBStoredRecord<K>[]; next_offset: number | null; catalog_revision: number;
}
export interface WBRecordSchemas {
  schema_version: 'aviation/wb-records@1'; schemas: Record<WBKind,Record<string,unknown>>;
  units: Record<string,string>; maximum_seats: 8; occupants_include_crew: true;
  fuel_rate_basis: 'total-aircraft-US-gallons-per-hour';
}
'''
    # Python calculator types are dependency-free projections of the same
    # complete closed request/response schema, not hand-maintained placeholders.
    def python_type(value):
        if '$ref' in value:return 'WB'+value['$ref'].rsplit('/',1)[-1]
        if 'const' in value:return 'Literal['+repr(value['const'])+']'
        if 'enum' in value:return 'Literal['+', '.join(repr(item) for item in value['enum'])+']'
        for key in ['anyOf','oneOf']:
            if key in value:return ' | '.join(python_type(item) for item in value[key])
        kind=value.get('type')
        if kind=='number':return 'float'
        if kind=='integer':return 'int'
        if kind=='boolean':return 'bool'
        if kind=='string':return 'str'
        if kind=='null':return 'None'
        if kind=='array':return 'list['+python_type(value['items'])+']'
        if kind=='object' and not value.get('properties'):
            patterns=value.get('patternProperties',{})
            extra=value.get('additionalProperties')
            if patterns:
                choices={python_type(item) for item in patterns.values()}
                if len(choices)!=1 or extra is not False:raise ValueError('Unsupported Python patterned map')
                return 'dict[str, '+next(iter(choices))+']'
            if isinstance(extra,dict):return 'dict[str, '+python_type(extra)+']'
        raise ValueError('Unsupported Python calculator schema')
    python_definitions={}
    for model in [calculation.CalculationRequest,calculation.CalculationReport,reverse.MissionSearchRequest,reverse.MissionSearchPage,*discovery_roots,*candidate_roots]:
        schema=model.model_json_schema()
        python_definitions.update(schema.get('$defs',{}))
        python_definitions[model.__name__]={key:value for key,value in schema.items() if key!='$defs'}
    python_text='''"""Generated closed calculator wire types from Planner's owning JSON schema."""
from __future__ import annotations
from typing import Literal, NotRequired, TypedDict

'''
    for name,definition in sorted(python_definitions.items()):
        if definition.get('type')!='object' or not definition.get('properties'):
            raise ValueError('Expected named Python calculator object')
        python_text+='class WB'+name+'(TypedDict):\n'
        required=set(definition.get('required',[]))
        for key,value in definition['properties'].items():
            if not key.isidentifier():raise ValueError('Unsupported Python wire property')
            annotation=python_type(value)
            if key not in required:annotation='NotRequired['+annotation+']'
            python_text+='    '+key+': '+annotation+'\n'
        python_text+='\n\n'
    python_text+="__all__=['WBCalculationRequest','WBCalculationReport','WBMissionSearchRequest','WBMissionSearchPage','WBSourceDiscoveryInput','WBSourceDiscoveryJobRequest','WBSourceDiscoveryPlan','WBSourceDiscoveryJob','WBSourceDiscoveryJobPage','WBCandidatePreviewRequest','WBCandidatePreview']\n"

    sdk=implementation/'packages/shared-sdk'
    return {implementation/'apps/flight-planner/frontend/src/services/weightBalanceReportSchemas.ts':'/** Derived JSON-compatible data; preserve its owning schema or captured HTTP fixture. */\nconst schemas: Record<string, unknown> = '+typescript_json(dict(numericCandidates=candidates.CandidatePreview.model_json_schema(),calculation=calculation.CalculationReport.model_json_schema(),search=reverse.MissionSearchPage.model_json_schema(),discoveryPlan=discovery.SourceDiscoveryPlan.model_json_schema(),discoveryJob=discovery.SourceDiscoveryJob.model_json_schema(),discoveryPage=discovery.SourceDiscoveryJobPage.model_json_schema()))+';\nexport default schemas;\n',
            sdk/'python/aviation/weight_balance_calculation.py':python_text,
            sdk/'src/aviation/weight-balance-records.ts':text,
            sdk/'conformance/weight-balance-records.json':json.dumps(dict(schema='aviation/wb-records@1',sha256=digest,schemas=schemas),indent=2)+'\n',
            sdk/'conformance/weight-balance-numeric-candidates.json':json.dumps({model.__name__:model.model_json_schema() for model in candidate_roots},indent=2)+'\n',
            sdk/'conformance/weight-balance-source-discovery.json':json.dumps({model.__name__:model.model_json_schema() for model in discovery_roots},indent=2)+'\n',
            sdk/'conformance/weight-balance-mission-search.json':json.dumps(dict(schema='aviation/wb-mission-search@1',request=reverse.MissionSearchRequest.model_json_schema(),response=reverse.MissionSearchPage.model_json_schema()),indent=2)+'\n',
            sdk/'conformance/weight-balance-calculation.json':json.dumps(dict(schema='aviation/wb-calculation@1',request=calculation.CalculationRequest.model_json_schema(),response=calculation.CalculationReport.model_json_schema()),indent=2)+'\n',
            sdk/'conformance/weight-balance-cohort.json':json.dumps(dict(schema='aviation/wb-cohort@1',model=module.CohortPreview.model_json_schema()),indent=2)+'\n',
            sdk/'conformance/mission-fuel-response.json':json.dumps(dict(schema='aviation/wb-mission-fuel@1',model=fuel_schema),indent=2)+'\n',
            sdk/'conformance/weight-balance-review.json':json.dumps(dict(schema='aviation/wb-review@1',schemas=review_schemas),indent=2)+'\n'}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check',action='store_true',help='Refuse any generated SDK schema/type drift without writing files')
    options=parser.parse_args()
    files=render()
    if options.check:
        stale=[str(path) for path,text in files.items() if not path.is_file() or path.read_text()!=text]
        if stale:raise SystemExit('W&B SDK schema/type drift: '+', '.join(stale))
    else:
        for path,text in files.items():path.write_text(text)
    print(json.dumps(dict(checked=options.check,files=len(files))))


if __name__=='__main__':main()
