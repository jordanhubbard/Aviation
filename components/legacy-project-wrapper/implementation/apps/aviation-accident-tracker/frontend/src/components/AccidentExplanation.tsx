import { useEffect, useRef } from 'react';
import { explainDecision, registerDecisionContext } from '@aviation/ai-explainer/browser';

export interface ExplanationEvent {
  registration: string;
  dateZ: string;
  category: string;
  aircraftType?: string;
  operator?: string;
  country?: string;
  fatalities?: number;
  injuries?: number;
  summary?: string;
  narrative?: string;
}
const attributionQuestion = 'Explain the recorded facts and classification. Distinguish evidence from speculation; do not invent an official cause.';
function selectedFacts(selected: ExplanationEvent) {
  return {
    application: 'Aviation Accident Tracker',
    decision: 'Classification and recorded contributing factors of the selected event',
    registration: selected.registration, date: selected.dateZ, category: selected.category,
    aircraft: selected.aircraftType, operator: selected.operator, country: selected.country,
    fatalities: selected.fatalities, injuries: selected.injuries,
    summary: selected.summary?.slice(0, 1000), narrative: selected.narrative?.slice(0, 2000),
  };
}
export function AccidentExplanation({ event }: { event: ExplanationEvent }) {
  const current = useRef(event);
  current.current = event;
  useEffect(() => registerDecisionContext(() => selectedFacts(current.current), attributionQuestion), []);
  return <>
    <p>AI explanations are not official findings.</p>
    <button type="button" style={{ minHeight: 44, minWidth: 44, padding: '8px 12px', font: 'inherit' }}
      onClick={() => { void explainDecision(selectedFacts(current.current), attributionQuestion); }}>
      Explain selected event
    </button>
  </>;
}
