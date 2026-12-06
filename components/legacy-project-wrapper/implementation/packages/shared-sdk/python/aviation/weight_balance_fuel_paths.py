"""Bounded planning fuel-volume proposals, never exhaustive W&B search."""
from __future__ import annotations
from fractions import Fraction
import math
import re


def _fields(value,keys):
    if type(value) is not dict or set(value)!=set(keys):raise ValueError('Unexpected fuel proposal fields')


def _number(value,maximum=1e6):
    if isinstance(value,bool) or not isinstance(value,(int,float)):raise ValueError('Finite fuel quantity required')
    try:value=float(value)
    except (OverflowError,ValueError) as error:raise ValueError('Finite fuel quantity required') from error
    if not math.isfinite(value) or not 0<=value<=maximum:raise ValueError('Fuel quantity outside bounds')
    return value


def _bound(value,maximum):
    value=_number(value,maximum)
    if not value.is_integer() or not 1<=value<=maximum:raise ValueError('Integer fuel proposal bound required')
    return int(value)


def _rows(value,minimum,maximum):
    if type(value) is not list or not minimum<=len(value)<=maximum:raise ValueError('Bounded fuel rows required')
    return value


def _id(value):
    if not isinstance(value,str) or re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.-]{0,47}',value) is None:
        raise ValueError('Whole fuel identifier required')
    return value


class _Stop(Exception):
    def __init__(self,reason):self.reason=reason


def propose_fuel_paths(value):
    _fields(value,['rampGallons','takeoffGallons','landingGallons','tanks','rules','maxPlans','maxNodes','maxWork'])
    ramp=_number(value['rampGallons']);takeoff=_number(value['takeoffGallons']);landing=_number(value['landingGallons'])
    if not landing<=takeoff<=ramp:raise ValueError('Ordered fuel phase totals required')
    tanks=[]
    for row in _rows(value['tanks'],0,8):
        _fields(row,['id','capacity']);tanks.append(dict(id=_id(row['id']),capacity=_number(row['capacity'])))
    tanks.sort(key=lambda row:row['id']);index={row['id']:i for i,row in enumerate(tanks)}
    if len(index)!=len(tanks):raise ValueError('Duplicate fuel tank')
    rules=[];seen=set()
    for row in _rows(value['rules'],0,16):
        _fields(row,['id','tankIds','maximumImbalance'])
        key=_id(row['id']);ids=[_id(item) for item in _rows(row['tankIds'],2,8)]
        if key in seen or len(set(ids))!=len(ids) or any(key not in index for key in ids):raise ValueError('Invalid fuel rule identities')
        seen.add(key);rules.append(dict(id=key,indices=sorted(index[key] for key in ids),maximum=_number(row['maximumImbalance'])))
    rules.sort(key=lambda row:row['id'])
    plans=_bound(value['maxPlans'],128);nodes=_bound(value['maxNodes'],8192);budget=_bound(value['maxWork'],2000000)
    result=dict(plans=[],complete=False,examinedNodes=0,work=0,rejectedCandidates=0,reason='exhausted-strategies')
    def charge():
        if result['work']>=budget:raise _Stop('work-limit')
        result['work']+=1
    parents=list(range(len(tanks)))
    def root(i):
        while parents[i]!=i:i=parents[i]
        return i
    # At most 8 tanks / 16 rules; validation and this topology pass are bounded.
    for rule in rules:
        if rule['maximum']==0:
            for i in rule['indices'][1:]:parents[root(i)]=root(rule['indices'][0])
    members={}
    for i in range(len(tanks)):members.setdefault(root(i),[]).append(i)
    units=sorted(members.values(),key=lambda group:tanks[group[0]]['id'])
    counts=[len(group) for group in units]
    capacities=[min(tanks[i]['capacity'] for i in group) for group in units]
    unit_index={tank:j for j,group in enumerate(units) for tank in group}
    def plain_sum(values):
        answer=0.
        for value in values:answer+=value
        return answer
    def valid(values,total,caps):
        charge()
        if any(not math.isfinite(q) or q<0 or q>caps[i] for i,q in enumerate(values)):return False
        exact=Fraction()
        for i,q in enumerate(values):charge();exact+=Fraction(q)*counts[i]
        return exact==Fraction(total)
    def repair(values,total,caps):
        for unit in [None,*range(len(units))]:
            attempt=list(values)
            if unit is not None:
                charge();attempt[unit]+=(total-plain_sum(q*counts[i] for i,q in enumerate(attempt)))/counts[unit]
            if valid(attempt,total,caps):return attempt
        return None
    def distribute(total,caps,style):
        values=[0.]*len(units)
        if style=='proportional':
            available=plain_sum(cap*counts[i] for i,cap in enumerate(caps));charge()
            if available:
                fraction=total/available
                for i,cap in enumerate(caps):charge();values[i]=cap*fraction
        elif style=='equal':
            remaining=total;active=list(range(len(units)))
            while active:
                charge();level=remaining/sum(counts[i] for i in active)
                capped=[i for i in active if caps[i]<level]
                if not capped:
                    for i in active:charge();values[i]=level
                    break
                for i in capped:charge();values[i]=caps[i];remaining-=caps[i]*counts[i]
                active=[i for i in active if i not in capped]
        else:
            remaining=total
            for i in style:
                charge();values[i]=max(0.,min(caps[i],remaining/counts[i]));remaining-=values[i]*counts[i]
        return repair(values,total,caps)
    def legal(values):
        for rule in rules:
            charge();quantities=[values[unit_index[i]] for i in rule['indices']]
            if Fraction(max(quantities))-Fraction(min(quantities))>Fraction(rule['maximum']):return False
        return True
    seen_ramps=set();seen_plans=set();corners=[]
    def emit(raw):
        if raw is None:
            result['rejectedCandidates']+=1;return
        signature=tuple(raw)
        if signature in seen_ramps:return
        seen_ramps.add(signature)
        for style in ['proportional','equal',list(range(len(units))),list(reversed(range(len(units))))]:
            if result['examinedNodes']>=nodes:raise _Stop('node-limit')
            result['examinedNodes']+=1;charge()
            middle=list(raw) if takeoff==ramp else distribute(takeoff,raw,style)
            last=None if middle is None else list(middle) if landing==takeoff else distribute(landing,middle,style)
            if last is None or not all(legal(q) for q in [raw,middle,last]):
                result['rejectedCandidates']+=1;continue
            key=(tuple(raw),tuple(middle),tuple(last))
            if key in seen_plans:continue
            seen_plans.add(key)
            def state(progress,values):
                return dict(progress=progress,fuel={tank['id']:values[unit_index[i]] for i,tank in enumerate(tanks)})
            states=[state(0,raw)]
            if takeoff!=ramp:states.append(state(.5,middle))
            states.append(state(1,last))
            result['plans'].append(dict(states=states,takeoffProgress=0 if takeoff==ramp else .5))
            if len(result['plans'])>=plans:raise _Stop('plan-limit')
    try:
        emit(distribute(ramp,capacities,'equal'));emit(distribute(ramp,capacities,'proportional'))
        size=len(units)
        orders=[[]] if not size else [order for offset in range(size) for order in
            [list(range(offset,size))+list(range(offset)),list(reversed(list(range(offset,size))+list(range(offset))))]]
        for order in orders:
            charge();corner=distribute(ramp,capacities,order)
            if corner is not None and tuple(corner) not in {tuple(q) for q in corners}:corners.append(corner)
            emit(corner)
        for depth in range(1,5):
            divisor=2**depth
            for numerator in range(1,divisor,2):
                fraction=numerator/divisor
                for a in range(len(corners)):
                    for b in range(a+1,len(corners)):
                        charge();mixed=[]
                        for i in range(size):charge();mixed.append(corners[a][i]+(corners[b][i]-corners[a][i])*fraction)
                        emit(repair(mixed,ramp,capacities))
    except _Stop as stop:result['reason']=stop.reason
    return result


__all__=['propose_fuel_paths']
