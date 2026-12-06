/** Bounded anonymous-occupant seating; no aircraft/source or flight approval. */
export interface SeatingSearchInput {
  seatIds: readonly string[];
  occupantWeights: readonly number[];
  crewSeatIds: readonly string[];
  minimumCrew: number;
  requiredSeatIds: readonly string[];
  maxAssignments: number;
  maxNodes: number;
}
export interface SeatingSearchResult {
  assignments: string[][];
  complete: boolean;
  examinedNodes: number;
}
export function enumerateSeating(input: SeatingSearchInput): SeatingSearchResult {
  const fields=['seatIds','occupantWeights','crewSeatIds','minimumCrew','requiredSeatIds','maxAssignments','maxNodes'];
  if(!input||typeof input!=='object'||Array.isArray(input)||
    ![Object.prototype,null].includes(Object.getPrototypeOf(input))||
    Object.keys(input).length!==fields.length||fields.some(key=>!Object.prototype.hasOwnProperty.call(input,key))){
    throw new TypeError('An exact seating enumeration input is required');
  }
  function number(value: unknown): number {
    if(typeof value!=='number'||!Number.isFinite(value))throw new RangeError('Seating values must be finite numbers');
    return value;
  }
  function integer(value: unknown,minimum: number,maximum: number): number {
    const result=number(value);
    if(!Number.isInteger(result)||result<minimum||result>maximum)throw new RangeError('Invalid seating work or crew bound');
    return result;
  }
  function ids(raw: readonly string[],minimum: number): string[] {
    if(!Array.isArray(raw)||raw.length<minimum||raw.length>8||
      Array.from(raw).some(item=>typeof item!=='string'||item.length<1||item.length>48||!(/[A-Za-z0-9]/).test(item[0])||(/[^A-Za-z0-9_.-]/).test(item))||
      new Set(raw).size!==raw.length)throw new TypeError('Invalid seating identifier list');
    return [...raw];
  }
  const seats=ids(input.seatIds,1).sort();
  const crew=new Set(ids(input.crewSeatIds,0)),required=new Set(ids(input.requiredSeatIds,0));
  if([...crew,...required].some(key=>!seats.includes(key)))throw new RangeError('Crew/required positions must name installed seats');
  if(!Array.isArray(input.occupantWeights)||input.occupantWeights.length<1||input.occupantWeights.length>8)throw new RangeError('One to eight occupant weights required');
  const weights=Array.from(input.occupantWeights,number);
  if(weights.some(value=>value<=0))throw new RangeError('Occupant weights must be positive');
  const minimum=integer(input.minimumCrew,0,8),maximum=integer(input.maxAssignments,1,4096),budget=integer(input.maxNodes,1,200000);
  const previous=weights.map((weight,index)=>{
    for(let j=index-1;j>=0;j--)if(weights[j]===weight)return j;
    return null;
  });
  const result: SeatingSearchResult={assignments:[],complete:true,examinedNodes:0};
  const path:string[]=[],used=new Set<string>();
  function visit(occupiedCrew:number):void {
    if(!result.complete)return;
    if(result.examinedNodes>=budget){result.complete=false;return;}
    result.examinedNodes++;
    const remaining=weights.length-path.length;
    if(remaining>seats.length-used.size||[...required].filter(key=>!used.has(key)).length>remaining||
      occupiedCrew+Math.min(remaining,[...crew].filter(key=>!used.has(key)).length)<minimum)return;
    if(remaining===0){
      if(result.assignments.length>=maximum)result.complete=false;
      else result.assignments.push([...path]);
      return;
    }
    const prior=previous[path.length];
    for(const seat of seats){
      if(used.has(seat)||(prior!==null&&seat<=path[prior]))continue;
      path.push(seat);used.add(seat);
      visit(occupiedCrew+Number(crew.has(seat)));
      used.delete(seat);path.pop();
      if(!result.complete)return;
    }
  }
  visit(0);
  return result;
}
