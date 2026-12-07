import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import {WeightBalanceCatalogClient,type WBCurrentRecord,type WBRecordReviewReceipt} from '@aviation/shared-sdk/aviation/aircraft-library'
import RecordReviewPanel from './RecordReviewPanel'
const id='wb_'+'a'.repeat(32),source='wb_'+'b'.repeat(32),sha='1'.repeat(64)
const record:WBCurrentRecord<'type'>={id,kind:'type',revision:1,catalog_revision:1,created_at:'2026-01-01T00:00:00Z',updated_at:'2026-01-01T00:00:00Z',
  data:{icao:'R8A',name:'Owned synthetic',state:'draft'},review_status:'none',review_candidate:{subject_sha256:sha,references:[]}}
const receipt=(number:number):WBRecordReviewReceipt=>({id:'wbr_'+String(number).padStart(32,'0'),record_id:id,kind:'type',record_revision:number+1,
  subject_sha256:sha,integrity_sha256:'f'.repeat(64),recorded_at:'2026-01-01T00:00:00+00:00',references:[],
  review:{reviewer:'Owned synthetic '+number,reviewed_at:'2026-01-01T00:00:00+00:00',method:'operator-entry',note:'Synthetic only',receipt_id:'wbr_'+String(number).padStart(32,'0'),subject_sha256:sha}})
afterEach(cleanup)
describe('bound saved-value review controls',()=>{
  it('requires an explicit attestation bound to the exact reference values shown',async()=>{
    const transport=vi.fn(async()=>({})),client=new WeightBalanceCatalogClient(transport),onReview=vi.fn(async()=>undefined)
    const {rerender}=render(<RecordReviewPanel record={record} client={client} dirty={false} disabled={false} onReview={onReview}/>)
    expect(transport).not.toHaveBeenCalled();expect(onReview).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Reviewer name'),{target:{value:'Owned test reviewer'}})
    fireEvent.change(screen.getByLabelText('Review note'),{target:{value:'Synthetic reviewed values'}})
    const button=screen.getByRole('button',{name:'Record review of saved values'});expect(button).toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox'));expect(button).toBeEnabled()
    const changed={...record,review_candidate:{subject_sha256:sha,references:[{id:source,kind:'source' as const,revision:1,subject_sha256:'2'.repeat(64)}]}}
    rerender(<RecordReviewPanel record={changed} client={client} dirty={false} disabled={false} onReview={onReview}/>)
    expect(screen.getByRole('checkbox')).not.toBeChecked();expect(button).toBeDisabled();expect(onReview).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('checkbox'));fireEvent.click(button)
    await waitFor(()=>expect(onReview).toHaveBeenCalledTimes(1))
    expect(onReview).toHaveBeenCalledWith({expected_revision:1,expected_subject_sha256:sha,expected_references:changed.review_candidate.references,
      reviewer:'Owned test reviewer',method:'operator-entry',note:'Synthetic reviewed values',attest_values_reviewed:true})
    expect(transport).not.toHaveBeenCalled()
  })
  it('does not mix receipt pages across catalog generations or fetch a replacement implicitly',async()=>{
    const calls:string[]=[]
    const client=new WeightBalanceCatalogClient(async path=>{calls.push(path);return {items:[receipt(calls.length)],record_present:true,next_offset:20,catalog_revision:calls.length===1?1:2}})
    render(<RecordReviewPanel record={record} client={client} dirty={false} disabled={false} onReview={async()=>undefined}/>)
    fireEvent.click(screen.getByRole('button',{name:'Load review history'}));await screen.findByText('Owned synthetic 1')
    fireEvent.click(screen.getByRole('button',{name:'Older review receipts'}));await screen.findByText('The catalog changed while paging review history. Refresh history before continuing.')
    expect(screen.getByText('Owned synthetic 1')).toBeInTheDocument();expect(screen.queryByText('Owned synthetic 2')).not.toBeInTheDocument();expect(calls).toHaveLength(2)
    fireEvent.click(screen.getByRole('button',{name:'Refresh review history'}));await screen.findByText('Owned synthetic 3')
    expect(screen.queryByText('Owned synthetic 1')).not.toBeInTheDocument();expect(calls).toHaveLength(3)
  })
})
