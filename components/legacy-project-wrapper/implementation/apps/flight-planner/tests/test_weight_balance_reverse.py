"""Real coherent target pages, source policy, cursors and aggregate witnesses."""
from copy import deepcopy
import importlib
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parent))
import test_weight_balance_basis as fixture
from test_weight_balance_context import TrackedStore
base=fixture.base
reverse=importlib.import_module(base.PACKAGE+'.weight_balance_reverse')
models=importlib.import_module(base.PACKAGE+'.weight_balance_reverse_models')


class ReverseMissionTests(unittest.TestCase):
    setUp=fixture.PlanningBasisTests.setUp
    review=fixture.PlanningBasisTests.review
    update=fixture.PlanningBasisTests.update
    derive=fixture.PlanningBasisTests.derive
    refresh=fixture.PlanningBasisTests.refresh
    reference=fixture.PlanningBasisTests.reference

    def tail(self,label,weight=1000,**extra):
        tail=self.catalog.create('tail',dict(registration='OWN-RV-'+label,configuration_id=self.config['id'],
            configuration_revision=self.config['revision'],state='entered',**extra))
        empty=self.catalog.create('empty_record',dict(tail_id=tail['id'],configuration_id=self.config['id'],
            configuration_revision=self.config['revision'],empty_weight_lb=weight,
            empty_position=dict(kind='arm',arm_in=10),datum_id='owned',
            empty_weight_convention='basic-empty-includes-unusable',state='entered'))
        # The retained cohort fixture uses owned-datum; preserve that actual datum.
        empty=self.catalog.update(empty['id'],dict(empty['data'],datum_id='owned-datum'),expected_revision=empty['revision'])
        tail=self.catalog.update(tail['id'],dict(tail['data'],current_empty_record_id=empty['id']),expected_revision=tail['revision'])
        return tail,empty

    def query(self,**options):
        return models.MissionSearchRequest(**dict(dict(expected_revision=self.mission['revision'],
            reference_policy='published-reference'),**options))

    def search(self,**options):
        return reverse.search_mission(self.store,self.catalog,self.mission['id'],self.query(**options))

    def test_real_tail_and_empirical_candidates_have_unsaved_complete_witnesses(self):
        first,_=self.tail('A',1000);second,_=self.tail('B',1200)
        stored=self.catalog.get(self.mission['id']);page=self.search()
        self.assertEqual([row['target']['id'] for row in page['items']],[first['id'],second['id'],self.config['id']])
        self.assertEqual([row['rank_metric']['data_quality'] for row in page['items']],['actual-tail','actual-tail','empirical-mean'])
        self.assertTrue(all(row['status']=='within-supplied-limits' for row in page['items']))
        for row in page['items']:
            report=row['report'];self.assertEqual(report['context_origin'],'proposed-target')
            self.assertTrue(report['result']['withinLimits']);self.assertEqual(report['total_occupants'],2)
            patch=report['allocation']['mission_patch'];self.assertEqual(report['allocation']['origin'],'proposed-not-saved')
            self.assertEqual(len(patch['occupant_seat_ids']),2);self.assertEqual(sum(patch['baggage_station_weights_lb'].values()),20)
        self.assertEqual(self.catalog.get(self.mission['id']),stored)
        self.assertEqual(page['coverage']['ranking_scope'],'returned-page');self.assertFalse(page['has_more'])

    def test_rank_ties_keep_equal_quality_margin_and_stable_record_order(self):
        a,_=self.tail('A');b,_=self.tail('B')
        page=self.search(candidate_kinds=['tail'])
        self.assertEqual([row['target']['id'] for row in page['items']],sorted([a['id'],b['id']]))
        self.assertEqual([row['rank'] for row in page['items']],[1,1])

    def test_pagination_binds_generation_and_criteria_without_skips(self):
        a,_=self.tail('A');b,_=self.tail('B');ids=[];cursor=None
        for _ in range(4):
            page=self.search(page_size=1,cursor=cursor)
            ids.extend(row['target']['id'] for row in page['items'])
            if not page['has_more']:break
            cursor=page['next_cursor']
        self.assertEqual(ids,sorted([a['id'],b['id']])+[self.config['id']]);self.assertEqual(len(set(ids)),3)
        first=self.search(page_size=1)
        changed=self.query(page_size=2,cursor=first['next_cursor'],reference_policy='empirical-only')
        with self.assertRaises(base.storage.RecordConflict):reverse.search_mission(self.store,self.catalog,self.mission['id'],changed)
        self.catalog.create('type',dict(icao='ZR79'))
        with self.assertRaises(base.storage.RecordConflict):self.search(cursor=first['next_cursor'])

    def test_visible_unknown_configuration_does_not_become_an_eight_seat_fit(self):
        unknown=self.catalog.create('configuration',dict(type_id=self.type['id'],name='Unknown owned geometry'))
        page=self.search(candidate_kinds=['configuration'])
        row=next(row for row in page['items'] if row['target']['id']==unknown['id'])
        self.assertEqual(row['status'],'insufficient-data');self.assertIsNone(row['report']['result'])
        self.assertIsNone(row['report']['aircraft']['seat_count']);self.assertFalse(page['coverage']['outcomes_complete'])

    def test_old_tail_binding_does_not_block_other_candidate_or_replace_actual_data(self):
        old,_=self.tail('OLD')
        self.mission=self.catalog.update(self.mission['id'],dict(self.mission['data'],tail_id=old['id']),expected_revision=self.mission['revision'])
        self.config=self.update(self.config,name='Updated owned configuration')
        current,_=self.tail('NEW')
        page=self.search(candidate_kinds=['tail'])
        rows={row['target']['id']:row for row in page['items']}
        self.assertEqual(rows[old['id']]['status'],'insufficient-data');self.assertIsNone(rows[old['id']]['report'])
        self.assertIn('stale-tail-configuration-or-empty-binding',rows[old['id']]['missing'])
        self.assertEqual(rows[current['id']]['status'],'within-supplied-limits')

    def test_published_and_manual_reference_policies_are_explicit_not_value_shopping(self):
        published=self.reference('published-typical')
        manual=self.reference()
        for row in [self.observation,self.second]:self.update(row,state='archived')
        empirical=self.search(reference_policy='empirical-only')
        self.assertEqual(empirical['items'][0]['status'],'insufficient-data')
        page=self.search(reference_policy='published-reference')
        self.assertEqual(page['items'][0]['report']['data_basis'],'published-typical')
        self.assertEqual(page['items'][0]['report']['estimate_basis']['reference']['id'],published['id'])
        self.update(published,state='archived')
        page=self.search(reference_policy='published-reference')
        self.assertEqual(page['items'][0]['status'],'insufficient-data')
        page=self.search(reference_policy='include-manual-assumptions')
        self.assertEqual(page['items'][0]['report']['data_basis'],'manual-assumption')
        self.assertEqual(page['items'][0]['report']['estimate_basis']['reference']['id'],manual['id'])

    def test_current_empirical_mean_does_not_fall_back_to_lighter_reference(self):
        self.reference()
        page=self.search(reference_policy='include-manual-assumptions')
        self.assertEqual(page['items'][0]['report']['data_basis'],'compatible-cohort-mean')

    def test_source_budget_exhaustion_has_no_partial_mean_or_numeric_search(self):
        query=self.query(candidate_kinds=['configuration'])
        with patch.object(reverse,'report_captured_loading',wraps=reverse.report_captured_loading) as project:
            page=reverse.search_mission(self.store,self.catalog,self.mission['id'],query,limits=reverse.ReadLimits(original_bytes=1))
        self.assertEqual(project.call_count,1)
        row=page['items'][0];self.assertEqual(row['status'],'indeterminate')
        self.assertIsNone(row['report']['result']);self.assertEqual(row['report']['cohort_summary']['empirical_sample_count'],0)
        self.assertFalse(page['coverage']['verification_complete'])
        with self.assertRaises(base.storage.CatalogUnavailable):
            reverse.search_mission(self.store,self.catalog,self.mission['id'],query,limits=reverse.ReadLimits(rows=1))

    def test_type_filter_and_excluded_inactive_records_preserve_scope(self):
        self.tail('A')
        other=self.catalog.create('type',dict(icao='ZV79'))
        self.catalog.create('configuration',dict(type_id=other['id'],name='Other owned type'))
        hidden=self.catalog.create('configuration',dict(type_id=self.type['id'],name='Archived owned',state='archived'))
        page=self.search(type_id=self.type['id'])
        self.assertNotIn(hidden['id'],[row['target']['id'] for row in page['items']])
        self.assertTrue(all(row['report'] is None or row['report']['aircraft']['type_id']==self.type['id'] for row in page['items']))
        empty_type=self.catalog.create('type',dict(icao='ZE79'))
        self.assertEqual(self.search(type_id=empty_type['id'])['items'],[])

    def test_candidate_cruise_rate_is_a_real_bound_row_and_never_faked(self):
        tail,_=self.tail('GPH',fuel_burn_gph=10,fuel_burn_phase='cruise',fuel_burn_conditions='Owned cruise')
        self.mission=self.catalog.update(self.mission['id'],dict(self.mission['data'],fuel_input_mode='duration',
            fuel_gallons=None,planned_burn_gallons=None,duration_hours=1,fuel_burn_gph=None,
            taxi_fuel_gallons=2,climb_fuel_gallons=3,reserve_minutes=30,reserve_rate_mode='same-as-cruise'),
            expected_revision=self.mission['revision'])
        page=self.search(candidate_kinds=['tail'],rate_policy='candidate-cruise-rate')
        row=page['items'][0];self.assertEqual(row['status'],'within-supplied-limits')
        self.assertEqual(row['report']['fuel']['selected_rate']['id'],tail['id'])
        self.assertEqual(row['report']['fuel']['selected_rate']['origin'],'selected-catalog')
        self.assertEqual(row['report']['fuel']['fuel']['rampGallons'],20)
        self.assertEqual(self.search(candidate_kinds=['tail'])['items'][0]['status'],'insufficient-data')

    def test_aggregate_search_and_proposed_target_never_mutate_or_reuse_saved_placements(self):
        self.tail('A');stored=self.catalog.get(self.mission['id'])
        page=self.search()
        self.assertIn('fuel_states',page['ignored_saved_fields'])
        for row in page['items']:
            report=row['report']
            self.assertIn('proposed-aircraft-context',[value['kind'] for value in report['assumptions']])
            self.assertEqual(report['allocation']['origin'],'proposed-not-saved')
        self.assertEqual(self.catalog.get(self.mission['id']),stored)

    def test_response_admission_keeps_whole_prefix_and_continues_before_unreturned_row(self):
        self.tail('A');self.tail('B')
        query=self.query()
        one=self.search(page_size=1);size=len(__import__('json').dumps(one,ensure_ascii=False).encode())
        # A modest complete-row allowance admits a prefix rather than truncation.
        full=reverse.search_mission(self.store,self.catalog,self.mission['id'],query)
        limit=max(size+300,10000)
        if len(__import__('json').dumps(full,ensure_ascii=False).encode())>limit:
            limited=reverse.search_mission(self.store,self.catalog,self.mission['id'],query,response_limit=limit)
            self.assertTrue(limited['coverage']['response_limited']);self.assertTrue(limited['has_more'])
            returned={row['target']['id'] for row in limited['items']}
            follow=self.search(cursor=limited['next_cursor'])
            self.assertFalse(returned & {row['target']['id'] for row in follow['items']})
        with self.assertRaises(reverse.SearchResponseTooLarge):
            reverse.search_mission(self.store,self.catalog,self.mission['id'],query,response_limit=1)

    def test_coherent_page_uses_one_reader_during_wal_writes(self):
        tail,empty=self.tail('A');before=self.search()
        original=self.catalog._target_loading_snapshot;changed=False
        def concurrent(*args,**kwargs):
            nonlocal changed
            if not changed:
                changed=True
                self.catalog.update(empty['id'],dict(empty['data'],empty_weight_lb=1200),expected_revision=empty['revision'])
                self.mission=self.catalog.update(self.mission['id'],dict(self.mission['data'],name='Later owned load'),
                    expected_revision=self.mission['revision'])
            return original(*args,**kwargs)
        with patch.object(self.catalog,'_target_loading_snapshot',side_effect=concurrent):during=self.search()
        self.assertTrue(changed);self.assertEqual(during,before)
        store=TrackedStore(self.store);catalog=base.storage.Catalog(store.connection,base.models.validate_record)
        store.calls.clear();store.traces.clear();store.cleanup.clear()
        reverse.search_mission(store,catalog,self.mission['id'],self.query())
        self.assertEqual(store.calls,['connection'])
        self.assertTrue(all(before==after and probe==1 for before,after,probe in store.cleanup))

    def test_flight_and_invalid_or_changed_scope_refuse_without_source_substitution(self):
        self.mission=self.catalog.update(self.mission['id'],dict(self.mission['data'],calculation_mode='flight'),
            expected_revision=self.mission['revision'])
        with self.assertRaises(base.storage.InvalidRecord):self.search()
        for options in [dict(candidate_kinds=[]),dict(candidate_kinds=['tail','tail']),dict(page_size=True),
                        dict(page_size=5),dict(reference_policy='unknown'),dict(limits={})]:
            with self.subTest(options=options),self.assertRaises(ValueError):self.query(**options)


if __name__=='__main__':unittest.main(verbosity=2)
