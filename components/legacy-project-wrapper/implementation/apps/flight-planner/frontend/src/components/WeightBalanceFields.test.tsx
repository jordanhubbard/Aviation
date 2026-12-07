import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import schemas from '../../../../../packages/shared-sdk/conformance/weight-balance-records.json'
import { WeightBalanceField } from './WeightBalanceFields'
import type { JSONValue, Schema } from '../services/weightBalanceCatalog'

afterEach(cleanup)
const root=schemas.schemas.mission as unknown as Schema
const schema=root.$defs!.MissionFuelState.properties!.tank_gallons
function Form(){
  const [value,setValue]=useState<JSONValue>({})
  return <><WeightBalanceField name="tank_gallons" path="fuel" root={root} schema={schema} value={value}
    onChange={setValue} lookup={async()=>{throw new Error('No reference/network read is permitted')}} disabled={false} issues={[]}/>
    <output data-testid="value">{JSON.stringify(value)}</output></>
}
describe('maintained numeric keyed map forms',()=>{
  it('uses the numeric pattern schema and retains numbers in the submitted value',()=>{
    render(<Form/>)
    fireEvent.change(screen.getByRole('textbox',{name:'New Usable fuel by tank (US gal) key'}),{target:{value:'main'}})
    fireEvent.click(screen.getByRole('button',{name:'Add entry'}))
    const quantity=screen.getByRole('spinbutton',{name:'Main'})
    expect(quantity).toHaveAttribute('max','100000')
    fireEvent.change(quantity,{target:{value:'20.5'}})
    expect(JSON.parse(screen.getByTestId('value').textContent!)).toEqual({main:20.5})
  })
  it('refuses unmatched/duplicate keys and stops at the declared eight-tank bound',()=>{
    render(<Form/>)
    const key=screen.getByRole('textbox',{name:'New Usable fuel by tank (US gal) key'})
    const add=screen.getByRole('button',{name:'Add entry'})
    fireEvent.change(key,{target:{value:'bad/key'}});expect(add).toBeDisabled()
    for(let index=0;index<8;index++){
      fireEvent.change(key,{target:{value:'tank-'+index}});expect(add).toBeEnabled()
      fireEvent.click(add)
      if(index===0){
        fireEvent.change(key,{target:{value:'tank-0'}});expect(add).toBeDisabled()
      }
    }
    fireEvent.change(key,{target:{value:'ninth'}});expect(add).toBeDisabled()
    expect(Object.keys(JSON.parse(screen.getByTestId('value').textContent!))).toHaveLength(8)
  })
})
