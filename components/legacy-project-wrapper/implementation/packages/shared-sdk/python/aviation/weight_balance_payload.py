"""Bounded continuous payload allocation; exact witness checks, outer pruning."""
from __future__ import annotations
import math
import re
from fractions import Fraction
from .weight_balance_path import evaluate_loading_path


def _fields(value,keys):
    if type(value) is not dict or set(value)!=set(keys):raise ValueError('Unexpected payload fields')

def _number(value,low=-1e12,high=1e12):
    if isinstance(value,bool) or not isinstance(value,(int,float)):raise ValueError('Finite payload number required')
    try:value=float(value)
    except (OverflowError,ValueError) as error:raise ValueError('Finite payload number required') from error
    if not math.isfinite(value) or not low<=value<=high:raise ValueError('Payload number outside bounds')
    return value

def _integer(value,high):
    value=_number(value,1,high)
    if not value.is_integer():raise ValueError('Integer payload work bound required')
    return int(value)

def _id(value):
    if not isinstance(value,str) or re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.-]{0,47}',value) is None:
        raise ValueError('Whole payload identifier required')
    return value

def _rows(value,maximum):
    if type(value) is not list or len(value)>maximum:raise ValueError('Bounded payload rows required')
    return value


def payload_moment_window(value):
    _fields(value,['knots','envelope','assignedMoment'])
    assigned=_number(value['assignedMoment'])
    checked=evaluate_loading_path(value['knots'],value['envelope'])
    low=-math.inf;high=math.inf
    for point in checked['checks']:
        limits=point['limits']
        if limits is None:return dict(status='infeasible',minimum=None,maximum=None,checks=len(checked['checks']))
        lower=math.nextafter(limits['forward']*point['weight'],-math.inf)
        lower=math.nextafter(lower-point['moment'],-math.inf)
        lower=math.nextafter(lower+assigned,-math.inf)
        upper=math.nextafter(limits['aft']*point['weight'],math.inf)
        upper=math.nextafter(upper-point['moment'],math.inf)
        upper=math.nextafter(upper+assigned,math.inf)
        low=max(low,lower);high=min(high,upper)
    if not math.isfinite(low) or not math.isfinite(high):raise ValueError('Moment window is unresolved')
    return dict(status='available' if low<=high else 'infeasible',minimum=low,maximum=high,checks=len(checked['checks']))


class _WorkLimit(Exception):pass


def allocate_payload(value):
    _fields(value,['totalWeight','stations','groups','momentWindow','maxNodes','maxWork'])
    total=_number(value['totalWeight'],0,1e6)
    stations=[]
    for row in _rows(value['stations'],32):
        _fields(row,['id','arm','maximum'])
        stations.append(dict(id=_id(row['id']),arm=_number(row['arm'],-1e6,1e6),maximum=_number(row['maximum'],0,1e6)))
    stations.sort(key=lambda row:row['id'])
    index={row['id']:i for i,row in enumerate(stations)}
    if len(index)!=len(stations):raise ValueError('Duplicate payload station')
    groups=[];seen=set()
    for row in _rows(value['groups'],32):
        _fields(row,['id','stationIds','maximum','fixedWeights'])
        key=_id(row['id']);members=[_id(item) for item in _rows(row['stationIds'],32)]
        if key in seen or len(set(members))!=len(members) or any(item not in index for item in members):
            raise ValueError('Invalid payload group identities')
        seen.add(key)
        groups.append(dict(id=key,members=sorted(index[item] for item in members),maximum=_number(row['maximum'],0,1e6),
                           fixed=[_number(item,0,1e6) for item in _rows(row['fixedWeights'],32)]))
    groups.sort(key=lambda row:row['id'])
    window=value['momentWindow']
    if window is not None:
        _fields(window,['minimum','maximum'])
        window=dict(minimum=_number(window['minimum']),maximum=_number(window['maximum']))
        if window['minimum']>window['maximum']:raise ValueError('Ordered payload moment interval required')
    nodes=_integer(value['maxNodes'],4096);budget=_integer(value['maxWork'],2000000)
    result=dict(status='indeterminate',allocation=None,totalWeight=None,moment=None,
                examinedNodes=0,work=0,unresolvedNodes=0,reason='node-limit')
    def charge():
        if result['work']>=budget:raise _WorkLimit()
        result['work']+=1
    def add(a,b,up):
        charge();return math.nextafter(a+b,math.inf if up else -math.inf)
    def sub(a,b,up):
        charge();return math.nextafter(a-b,math.inf if up else -math.inf)
    def summed(values,up):
        answer=0.
        for item in values:answer=add(answer,item,up)
        return answer
    def exact_sum(values):
        answer=Fraction()
        for item in values:charge();answer+=Fraction(item)
        return answer
    def plain_sum(values):
        answer=0.
        for item in values:answer+=item
        return answer
    def exact_moment(weights):
        answer=Fraction()
        for i,weight in enumerate(weights):charge();answer+=Fraction(weight)*Fraction(stations[i]['arm'])
        return answer
    def proposal(weights):
        charge()
        if any(not math.isfinite(w) or w<0 or w>stations[i]['maximum'] for i,w in enumerate(weights)):return None
        if exact_sum(weights)!=Fraction(total):return None
        for group in groups:
            if exact_sum(group['fixed']+[weights[i] for i in group['members']])>Fraction(group['maximum']):return None
        moment=exact_moment(weights)
        if window and not Fraction(window['minimum'])<=moment<=Fraction(window['maximum']):return None
        display=float(moment)
        if not math.isfinite(display) or (moment and display==0):return None
        return display
    def greedy(lo,hi,order):
        weights=list(lo)
        for i in order:
            charge();remaining=total-plain_sum(weights)
            if remaining<=0:break
            room=hi[i]-weights[i]
            for group in groups:
                if i in group['members']:
                    charge();room=min(room,group['maximum']-plain_sum(group['fixed'])-plain_sum(weights[j] for j in group['members']))
            amount=max(0.,min(remaining,room))
            weights[i]+=amount
        # A representable residual may be repaired, but never hidden as tolerance.
        for i in [None,*order]:
            attempt=list(weights)
            if i is not None:attempt[i]+=total-plain_sum(attempt)
            if any(attempt[j]<lo[j] or attempt[j]>hi[j] for j in range(len(attempt))):continue
            # Check mass/capacity/groups here, independently of the moment guide.
            if exact_sum(attempt)!=Fraction(total):continue
            if any(exact_sum(g['fixed']+[attempt[j] for j in g['members']])>Fraction(g['maximum']) for g in groups):continue
            return attempt
        return None
    stack=[([0.]*len(stations),[row['maximum'] for row in stations])]
    try:
        while stack:
            if result['examinedNodes']>=nodes:break
            lo,hi=stack.pop();result['examinedNodes']+=1
            if summed(lo,False)>total or summed(hi,True)<total:continue
            rejected=False
            for i in range(len(stations)):
                lo[i]=max(lo[i],sub(total,summed([hi[j] for j in range(len(hi)) if j!=i],True),False),0.)
                hi[i]=min(hi[i],sub(total,summed([lo[j] for j in range(len(lo)) if j!=i],False),True))
            for group in groups:
                if summed(group['fixed']+[lo[i] for i in group['members']],False)>group['maximum']:
                    rejected=True;break
                for i in group['members']:
                    hi[i]=min(hi[i],sub(group['maximum'],summed(group['fixed']+[lo[j] for j in group['members'] if j!=i],False),True))
            if rejected or any(a>b for a,b in zip(lo,hi)):continue
            if window:
                lower=[];upper=[]
                for i,row in enumerate(stations):
                    a,b=(lo[i],hi[i]) if row['arm']>=0 else (hi[i],lo[i])
                    charge();lower.append(math.nextafter(a*row['arm'],-math.inf))
                    charge();upper.append(math.nextafter(b*row['arm'],math.inf))
                if summed(lower,False)>window['maximum'] or summed(upper,True)<window['minimum']:continue
            order=sorted(range(len(stations)),key=lambda i:(stations[i]['arm'],stations[i]['id']))
            first=greedy(lo,hi,order);last=greedy(lo,hi,list(reversed(order)))
            candidates=[item for item in [first,last] if item is not None]
            if first is not None and last is not None and window:
                a=float(exact_moment(first))
                b=float(exact_moment(last))
                if a!=b:
                    target=max(min((window['minimum']+window['maximum'])/2,max(a,b)),min(a,b))
                    fraction=(target-a)/(b-a)
                    if 0<=fraction<=1:candidates.append([first[i]+(last[i]-first[i])*fraction for i in range(len(first))])
            for weights in candidates:
                moment=proposal(weights)
                if moment is not None:
                    result.update(status='witness-found',allocation=[dict(id=row['id'],weight=weights[i]) for i,row in enumerate(stations)],
                                  totalWeight=total,moment=moment,reason='witness')
                    return result
            if not lo or all(a==b for a,b in zip(lo,hi)):
                result['unresolvedNodes']+=1;continue
            i=max(range(len(lo)),key=lambda j:hi[j]-lo[j])
            middle=lo[i]+(hi[i]-lo[i])/2
            if not lo[i]<middle<hi[i]:result['unresolvedNodes']+=1;continue
            upper_lo=list(lo);upper_lo[i]=middle
            lower_hi=list(hi);lower_hi[i]=middle
            stack.append((upper_lo,list(hi)));stack.append((list(lo),lower_hi))
        if not stack:
            result.update(status='indeterminate' if result['unresolvedNodes'] else 'infeasible',
                          reason='unresolved-numbers' if result['unresolvedNodes'] else 'exhausted-boxes')
    except _WorkLimit:result['reason']='work-limit'
    return result

__all__=['allocate_payload','payload_moment_window']
