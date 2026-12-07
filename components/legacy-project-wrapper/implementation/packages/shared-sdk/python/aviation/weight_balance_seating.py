"""Bounded anonymous-occupant seating enumeration; no aircraft/source approval."""
from __future__ import annotations
import math
import re

_KEYS={'seatIds','occupantWeights','crewSeatIds','minimumCrew','requiredSeatIds','maxAssignments','maxNodes'}


def enumerate_seating(value):
    if type(value) is not dict or set(value)!=_KEYS:
        raise ValueError('An exact seating enumeration input is required')
    def number(raw):
        if isinstance(raw,bool) or not isinstance(raw,(int,float)):
            raise ValueError('Seating values must be finite numbers')
        try:result=float(raw)
        except (ValueError,OverflowError) as error:raise ValueError('Nonfinite seating number') from error
        if not math.isfinite(result):raise ValueError('Nonfinite seating number')
        return result
    def integer(raw,minimum,maximum):
        result=number(raw)
        if not result.is_integer() or not minimum<=result<=maximum:
            raise ValueError('Invalid seating work or crew bound')
        return int(result)
    def ids(raw,minimum):
        if type(raw) is not list or not minimum<=len(raw)<=8:
            raise ValueError('Seating identifiers need bounded lists')
        if any(not isinstance(item,str) or re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.-]{0,47}',item) is None for item in raw):
            raise ValueError('Invalid seating identifier')
        if len(set(raw))!=len(raw):raise ValueError('Duplicate seating identifier')
        return list(raw)
    seats=sorted(ids(value['seatIds'],1))
    crew=set(ids(value['crewSeatIds'],0));required=set(ids(value['requiredSeatIds'],0))
    if not crew.issubset(seats) or not required.issubset(seats):
        raise ValueError('Crew/required positions must name installed seats')
    raw=value['occupantWeights']
    if type(raw) is not list or not 1<=len(raw)<=8:raise ValueError('One to eight occupant weights required')
    weights=[number(item) for item in raw]
    if any(item<=0 for item in weights):raise ValueError('Occupant weights must be positive')
    minimum=integer(value['minimumCrew'],0,8)
    maximum=integer(value['maxAssignments'],1,4096);budget=integer(value['maxNodes'],1,200000)
    result=dict(assignments=[],complete=True,examinedNodes=0)
    previous=[]
    for index,weight in enumerate(weights):
        previous.append(next((j for j in range(index-1,-1,-1) if weights[j]==weight),None))
    path=[];used=set()
    def visit(occupied_crew):
        if not result['complete']:return
        if result['examinedNodes']>=budget:
            result['complete']=False;return
        result['examinedNodes']+=1
        remaining=len(weights)-len(path)
        if (remaining>len(seats)-len(used) or len(required-used)>remaining
                or occupied_crew+min(remaining,len(crew-used))<minimum):
            return
        if remaining==0:
            if len(result['assignments'])>=maximum:result['complete']=False
            else:result['assignments'].append(list(path))
            return
        index=len(path);prior=previous[index]
        for seat in seats:
            if seat in used or (prior is not None and seat<=path[prior]):continue
            path.append(seat);used.add(seat)
            visit(occupied_crew+int(seat in crew))
            used.remove(seat);path.pop()
            if not result['complete']:return
    visit(0)
    return result


__all__=['enumerate_seating']
