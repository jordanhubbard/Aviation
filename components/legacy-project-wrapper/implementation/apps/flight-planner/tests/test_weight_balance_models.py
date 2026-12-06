"""Typed W&B JSON and actual catalog integration, using synthetic owned data."""
from contextlib import contextmanager
from copy import deepcopy
import importlib.util
import json
from pathlib import Path
import socket
import sqlite3
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1] / 'backend/app/services/aircraft_library'
PACKAGE = 'owned_wb_domain'
package = types.ModuleType(PACKAGE)
package.__path__ = [str(ROOT)]
sys.modules[PACKAGE] = package
models = importlib.import_module(PACKAGE + '.weight_balance_models')
catalog = importlib.import_module(PACKAGE + '.weight_balance_catalog')
ValidationError = __import__('pydantic').ValidationError
ID = 'wb_' + '1' * 32
SOURCE = 'wb_' + '2' * 32
TAIL = 'wb_' + '3' * 32


def configuration(**updates):
    value = dict(type_id=ID, name='Owned synthetic four-seat geometry', seat_count=4, minimum_crew=1,
                 datum_id='owned-datum', empty_weight_convention='basic-empty-includes-unusable',
                 stations=[{'station_id': 'front', 'name': 'Front', 'kind': 'occupant', 'arm_in': -5},
                           {'station_id': 'rear', 'name': 'Rear', 'kind': 'occupant', 'arm_in': 20},
                           {'station_id': 'bags', 'name': 'Baggage', 'kind': 'baggage', 'arm_in': 40, 'maximum_weight_lb': 120}],
                 seats=[{'seat_id': 'pilot', 'station_id': 'front', 'role': 'pilot'},
                        {'seat_id': 'copilot', 'station_id': 'front'},
                        {'seat_id': 'left-rear', 'station_id': 'rear'},
                        {'seat_id': 'right-rear', 'station_id': 'rear'}],
                 required_crew_seat_ids=['pilot'],
                 station_group_limits=[{'group_id': 'luggage', 'name': 'Baggage', 'station_ids': ['bags'], 'maximum_weight_lb': 120}],
                 envelope=[{'weight_lb': 2500, 'forward_in': -3, 'aft_in': 25},
                           {'weight_lb': 1000, 'forward_in': -10, 'aft_in': 20}],
                 weight_limits={'takeoff_lb': 2500, 'ramp_lb': 2510, 'landing_lb': 2450},
                 fuel_type='avgas', fuel_quantity_basis='usable',
                 fuel_tanks=[{'tank_id': 'left', 'name': 'Left', 'usable_capacity_gal': 20, 'density_lb_per_gal': 6, 'arm_in': 0},
                             {'tank_id': 'right', 'name': 'Right', 'usable_capacity_gal': 20, 'density_lb_per_gal': 6, 'arm_in': 0}],
                 fuel_loading_rules=[{'rule_id': 'symmetry', 'name': 'Equal tanks', 'tank_ids': ['left', 'right'], 'kind': 'equal-quantity'}])
    value.update(updates)
    return value


class DomainTests(unittest.TestCase):
    def assert_invalid(self, kind, data):
        with self.assertRaises((ValidationError, ValueError)):
            models.validate_record(kind, data)

    def test_shared_normalizers_canonicalize_type_and_tail_without_mutating_input(self):
        data = {'icao': ' c172 ', 'name': ' Example '}
        normalized = models.validate_record('type', data)
        self.assertEqual(normalized['icao'], 'C172')
        self.assertEqual(normalized['name'], 'Example')
        self.assertEqual(data['icao'], ' c172 ')
        tail = models.validate_record('tail', {'registration': ' test-001 ', 'configuration_id': ID, 'configuration_revision': 1})
        self.assertEqual(tail['registration'], 'TEST-001')

    def test_unknown_keys_and_claimed_approvals_are_not_silently_retained(self):
        self.assert_invalid('type', {'icao': 'TEST', 'flight_approved': True})
        self.assert_invalid('tail', {'registration': 'TEST-001', 'configuration_id': ID, 'configuration_revision': 1, 'actual_empty_weight': 1500})
        with self.assertRaises(ValueError):
            models.validate_record('unknown', {})

    def test_numeric_strings_booleans_and_nonfinite_values_are_refused(self):
        for value in ['4', True, 4.0]:
            self.assert_invalid('configuration', configuration(seat_count=value))
        for value in [True, '10', 0, -1, float('nan'), float('inf')]:
            self.assert_invalid('type', {'icao': 'TEST', 'fuel_burn_gph': value})

    def test_optional_gph_remains_unknown_and_requires_explicit_provenance_links(self):
        self.assertIsNone(models.validate_record('type', {'icao': 'TEST'})['fuel_burn_gph'])
        self.assert_invalid('type', {'icao': 'TEST', 'fuel_burn_gph': 10, 'fuel_burn_source_id': SOURCE})
        result = models.validate_record('type', {'icao': 'TEST', 'fuel_burn_gph': 10, 'fuel_burn_source_id': SOURCE, 'source_ids': [SOURCE]})
        self.assertEqual(result['fuel_burn_gph'], 10)
        self.assertEqual(result['fuel_burn_phase'], 'unspecified')

    def test_reviewed_state_needs_attribution_but_is_not_a_flight_approval(self):
        self.assert_invalid('type', {'icao': 'TEST', 'state': 'reviewed'})
        result = models.validate_record('type', {'icao': 'TEST', 'state': 'reviewed', 'review': {'reviewer': 'Owned fixture', 'reviewed_at': '2026-01-02T03:04:05+02:00', 'method': 'source-review', 'note': 'Synthetic source review'}})
        self.assertEqual(result['review']['reviewed_at'], '2026-01-02T01:04:05+00:00')
        self.assertNotIn('flight_approved', result)

    def test_unknown_geometry_is_representable_without_invented_zero_values(self):
        value = models.validate_record('configuration', {'type_id': ID, 'name': 'Incomplete candidate'})
        self.assertIsNone(value['seat_count'])
        self.assertIsNone(value['minimum_crew'])
        self.assertIsNone(value['datum_id'])
        self.assertIsNone(value['weight_limits']['takeoff_lb'])
        self.assertEqual(value['empty_weight_convention'], 'unknown')

    def test_eight_total_seats_and_real_crew_bounds(self):
        value = models.validate_record('configuration', {'type_id': ID, 'name': 'Eight total seats', 'seat_count': 8, 'minimum_crew': 1})
        self.assertEqual(value['seat_count'], 8)
        for seats, crew in [(9, 1), (0, 1), (2, 3), (4, 0)]:
            self.assert_invalid('configuration', {'type_id': ID, 'name': 'Invalid', 'seat_count': seats, 'minimum_crew': crew})

    def test_signed_datum_geometry_is_stored_without_changing_legacy_validation(self):
        value = models.validate_record('configuration', configuration())
        self.assertEqual(value['stations'][0]['arm_in'], -5)
        self.assertEqual(value['fuel_tanks'][0]['arm_in'], 0)
        self.assertEqual(value['envelope'][0]['weight_lb'], 1000)

    def test_seat_station_roles_counts_and_uniqueness(self):
        for change in ['unknown', 'baggage', 'count', 'duplicate', 'crew']:
            data = configuration()
            if change == 'unknown': data['seats'][0]['station_id'] = 'missing'
            if change == 'baggage': data['seats'][0]['station_id'] = 'bags'
            if change == 'count': data['seat_count'] = 3
            if change == 'duplicate': data['seats'][1]['seat_id'] = 'pilot'
            if change == 'crew': data['required_crew_seat_ids'] = ['copilot']
            self.assert_invalid('configuration', data)

    def test_station_groups_must_reference_unique_known_stations(self):
        for values in [['missing'], ['bags', 'bags']]:
            data = configuration()
            data['station_group_limits'][0]['station_ids'] = values
            self.assert_invalid('configuration', data)

    def test_envelope_rows_require_distinct_weights_and_ordered_cg_limits(self):
        for rows in [[{'weight_lb': 1000, 'forward_in': 0, 'aft_in': 10}],
                     [{'weight_lb': 1000, 'forward_in': 0, 'aft_in': 10}] * 2,
                     [{'weight_lb': 1000, 'forward_in': 20, 'aft_in': 10}, {'weight_lb': 2000, 'forward_in': 0, 'aft_in': 10}]]:
            self.assert_invalid('configuration', configuration(envelope=rows))

    def test_explicit_zero_station_limit_is_not_unknown_or_unlimited(self):
        data = configuration()
        data['stations'][2]['maximum_weight_lb'] = 0
        self.assertEqual(models.validate_record('configuration', data)['stations'][2]['maximum_weight_lb'], 0)

    def test_independent_published_weight_limits_are_not_silently_inferred(self):
        value = models.validate_record('configuration', configuration(weight_limits={'takeoff_lb': 2500, 'landing_lb': 2600, 'zero_fuel_lb': 2700}))
        self.assertEqual(value['weight_limits']['landing_lb'], 2600)
        self.assert_invalid('configuration', configuration(weight_limits={'takeoff_lb': 2500, 'not_applicable': {'takeoff_lb': 'Conflict'}}))
        self.assert_invalid('configuration', configuration(weight_limits={'not_applicable': {'unknown_limit': 'No'}}))

    def test_fuel_curves_tanks_and_balance_rules_are_explicit(self):
        data = configuration()
        data['fuel_tanks'][0].pop('arm_in')
        data['fuel_tanks'][0]['moment_curve'] = [{'usable_gallons': 20, 'moment_lb_in': -120}, {'usable_gallons': 0, 'moment_lb_in': 0}]
        value = models.validate_record('configuration', data)
        self.assertEqual(value['fuel_tanks'][0]['moment_curve'][0]['usable_gallons'], 0)
        both = deepcopy(data)
        both['fuel_tanks'][0]['arm_in'] = 0
        self.assert_invalid('configuration', both)
        duplicate = deepcopy(data)
        duplicate['fuel_tanks'][0]['moment_curve'][1]['usable_gallons'] = 20
        self.assert_invalid('configuration', duplicate)
        outside = deepcopy(data)
        outside['fuel_tanks'][0]['moment_curve'][0]['usable_gallons'] = 21
        self.assert_invalid('configuration', outside)
        bad = configuration()
        bad['fuel_loading_rules'][0]['tank_ids'] = ['unknown']
        self.assert_invalid('configuration', bad)

    def test_no_fuel_type_does_not_silently_keep_fuel_tanks(self):
        self.assert_invalid('configuration', configuration(fuel_type='none'))

    def test_empty_reference_uses_one_explicit_signed_arm_or_moment(self):
        base = {'tail_id': TAIL, 'configuration_id': ID, 'configuration_revision': 1, 'empty_weight_lb': 1500}
        for position in [{'kind': 'arm', 'arm_in': 0}, {'kind': 'moment', 'moment_lb_in': -4500}]:
            self.assertEqual(models.validate_record('empty_record', {**base, 'empty_position': position})['empty_position'], position)
        self.assert_invalid('empty_record', {**base, 'empty_position': {'kind': 'arm', 'arm_in': 0, 'moment_lb_in': 0}})

    def test_source_metadata_has_real_dates_document_identity_and_no_network_effect(self):
        with patch.object(socket, 'getaddrinfo', side_effect=AssertionError('No DNS in record validation')):
            result = models.validate_record('source', {'title': 'Candidate', 'source_kind': 'web-candidate', 'source_url': 'https://manufacturer.example/manual.pdf#page=3', 'effective_date': '2024-02-29'})
        self.assertEqual(result['effective_date'], '2024-02-29')
        self.assert_invalid('source', {'title': 'Bad date', 'source_kind': 'manual-entry', 'effective_date': '2025-02-29'})
        self.assert_invalid('source', {'title': 'Missing hash', 'source_kind': 'aircraft-document', 'document_id': 'doc_' + 'a' * 32})
        self.assert_invalid('source', {'title': 'No timezone', 'source_kind': 'manual-entry', 'retrieved_at': '2026-01-01T10:00:00'})

    def test_obvious_private_or_credentialed_source_urls_are_not_accepted(self):
        for url in ['file:///etc/passwd', 'http://localhost/a', 'http://127.0.0.1/a', 'https://u:p@example.com/a', 'http://example.local/a', 'http://[::1]/a', 'http://example.com:99999/a']:
            self.assert_invalid('source', {'title': 'Bad URL', 'source_kind': 'web-candidate', 'source_url': url})

    def test_source_registration_duplicates_cannot_hide_behind_normalization(self):
        self.assert_invalid('source', {'title': 'Duplicate', 'source_kind': 'manual-entry', 'registrations': ['test-001', 'TEST-001']})

    def test_measured_samples_need_independence_and_historical_context_needs_date(self):
        base = {'configuration_id': ID, 'configuration_revision': 1, 'source_id': SOURCE}
        self.assert_invalid('observation', {**base, 'state': 'entered', 'sample_class': 'measured-aircraft'})
        valid = models.validate_record('observation', {**base, 'state': 'entered', 'sample_class': 'measured-aircraft', 'independent_sample_id': 'owned-airframe-A'})
        self.assertEqual(valid['independent_sample_id'], 'owned-airframe-A')
        self.assert_invalid('observation', {**base, 'airframe_context': 'historical'})
        valid = models.validate_record('observation', {**base, 'airframe_context': 'historical', 'observed_on': '2025-01-01'})
        self.assertEqual(valid['airframe_context'], 'historical')

    def test_manual_estimates_cannot_claim_to_be_persisted_empirical_aggregates(self):
        self.assert_invalid('estimate', {'configuration_id': ID, 'configuration_revision': 1, 'name': 'Not a mean', 'basis': 'empirical-mean', 'sample_count': 10})

    def test_total_occupants_already_includes_crew(self):
        value = models.validate_record('mission', {'name': 'Payload search', 'occupants': 8, 'fuel_gallons': 30, 'baggage_weight_lb': 100})
        self.assertEqual(value['occupants'], 8)
        self.assertEqual(value['assumed_occupant_weight_lb'], 180)
        self.assertIsNone(value['fuel_burn_gph'])
        for count in [0, 9, True, '4']:
            self.assert_invalid('mission', {'name': 'Bad count', 'occupants': count})

    def test_individual_weights_require_every_person_and_do_not_discard_an_average(self):
        value = models.validate_record('mission', {'name': 'Actual occupants', 'occupants': 2, 'occupant_weight_mode': 'individual', 'occupant_weights_lb': [180, 150]})
        self.assertIsNone(value['assumed_occupant_weight_lb'])
        self.assertEqual(value['occupant_weights_lb'], [180, 150])
        self.assert_invalid('mission', {'name': 'Missing crew', 'occupants': 2, 'occupant_weight_mode': 'individual', 'occupant_weights_lb': [150]})
        self.assert_invalid('mission', {'name': 'Ambiguous', 'occupants': 2, 'occupant_weight_mode': 'individual', 'occupant_weights_lb': [180, 150], 'assumed_occupant_weight_lb': 170})

    def test_explicit_seats_and_luggage_must_match_requested_loads(self):
        self.assert_invalid('mission', {'name': 'Double seat', 'occupants': 2, 'occupant_seat_ids': ['pilot', 'pilot']})
        self.assert_invalid('mission', {'name': 'Bad split', 'occupants': 2, 'baggage_weight_lb': 100, 'baggage_station_weights_lb': {'bags': 90}})
        value = models.validate_record('mission', {'name': 'Split', 'occupants': 2, 'baggage_weight_lb': 100, 'baggage_station_weights_lb': {'bags-a': 60, 'bags-b': 40}})
        self.assertEqual(value['baggage_station_weights_lb'], {'bags-a': 60, 'bags-b': 40})

    def test_gallons_and_duration_modes_do_not_silently_drop_inputs(self):
        value = models.validate_record('mission', {'name': 'Explicit gallons', 'occupants': 1, 'fuel_gallons': 20})
        self.assertEqual(value['fuel_gallons'], 20)
        value = models.validate_record('mission', {'name': 'Duration', 'occupants': 1, 'fuel_input_mode': 'duration', 'duration_hours': 2})
        self.assertIsNone(value['fuel_gallons'])
        self.assertIsNone(value['fuel_burn_gph'])  # may resolve per candidate, never zero
        self.assert_invalid('mission', {'name': 'No time', 'occupants': 1, 'fuel_input_mode': 'duration'})
        self.assert_invalid('mission', {'name': 'Dropped gallons', 'occupants': 1, 'fuel_input_mode': 'duration', 'duration_hours': 2, 'fuel_gallons': 20})
        self.assert_invalid('mission', {'name': 'Too much burn', 'occupants': 1, 'fuel_gallons': 20, 'planned_burn_gallons': 21})

    def test_explicit_fuel_paths_preserve_monotone_tanks_and_takeoff_identity(self):
        states=[dict(progress=0,tank_gallons=dict(left=10,right=10)),
                dict(progress=.25,tank_gallons=dict(left=9,right=9)),
                dict(progress=1,tank_gallons=dict(left=5,right=5))]
        data=dict(name='Owned explicit fuel path',occupants=2,fuel_states=states,takeoff_progress=.25)
        original=deepcopy(data);value=models.validate_record('mission',data)
        self.assertEqual(data,original);self.assertEqual(value['fuel_states'],states)
        self.assertEqual(value['takeoff_progress'],.25)
        maximum=[dict(progress=i/127,tank_gallons={str(j):128-i for j in range(8)}) for i in range(128)]
        self.assertEqual(len(models.validate_record('mission',dict(name='Owned maximum bounded path',occupants=1,
            fuel_states=maximum,takeoff_progress=maximum[1]['progress']))['fuel_states']),128)
        mutations=[
            lambda v:v.update(takeoff_progress=None),
            lambda v:v.update(takeoff_progress=.5),
            lambda v:v.update(fuel_states=[]),
            lambda v:v['fuel_states'].pop(),
            lambda v:v['fuel_states'][0].update(progress=.1),
            lambda v:v['fuel_states'][-1].update(progress=.9),
            lambda v:v['fuel_states'][1].update(progress=0),
            lambda v:v['fuel_states'][1]['tank_gallons'].update(left=11),
            lambda v:v['fuel_states'][1]['tank_gallons'].pop('right'),
            lambda v:v['fuel_states'][1]['tank_gallons'].update(extra=0),
            lambda v:v['fuel_states'][1]['tank_gallons'].update(left=True),
            lambda v:v['fuel_states'][1]['tank_gallons'].update(left=-1),
            lambda v:v['fuel_states'][1].update(tank_gallons={}),
            lambda v:v.update(fuel_states=maximum+[maximum[-1]]),
        ]
        for mutate in mutations:
            value=deepcopy(data);mutate(value)
            with self.subTest(value=value):self.assert_invalid('mission',value)

    def test_all_eight_models_supply_closed_json_schemas_and_roundtrip_json(self):
        self.assertEqual(set(models.RECORD_MODELS), catalog.KINDS)
        for kind, model in models.RECORD_MODELS.items():
            with self.subTest(kind=kind):
                schema = model.model_json_schema()
                self.assertFalse(schema['additionalProperties'])
                self.assertIn('properties', schema)
                json.dumps(schema, allow_nan=False)


class TypedCatalogTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='aviation-owned-domain-')
        self.addCleanup(self.temp.cleanup)
        self.db = Path(self.temp.name) / 'owned.sqlite3'
        self.catalog = catalog.Catalog(self.connection, models.validate_record)

    @contextmanager
    def connection(self):
        connection = sqlite3.connect(self.db, timeout=5)
        connection.row_factory = sqlite3.Row
        connection.execute('PRAGMA foreign_keys=ON')
        try:
            with connection:
                yield connection
        finally:
            connection.close()

    def graph(self):
        out = {}
        out['type'] = self.catalog.create('type', {'icao': 'TEST', 'name': 'Owned synthetic type'})
        config = configuration(type_id=out['type']['id'])
        out['configuration'] = self.catalog.create('configuration', config)
        out['source'] = self.catalog.create('source', {'title': 'Owned manual evidence', 'source_kind': 'manual-entry'})
        out['tail'] = self.catalog.create('tail', {'registration': 'TEST-001', 'configuration_id': out['configuration']['id'], 'configuration_revision': 1})
        out['empty_record'] = self.catalog.create('empty_record', {'tail_id': out['tail']['id'], 'configuration_id': out['configuration']['id'], 'configuration_revision': 1, 'source_ids': [out['source']['id']], 'empty_weight_lb': 1500, 'empty_position': {'kind': 'arm', 'arm_in': 0}})
        out['observation'] = self.catalog.create('observation', {'configuration_id': out['configuration']['id'], 'configuration_revision': 1, 'tail_id': out['tail']['id'], 'empty_record_id': out['empty_record']['id'], 'source_id': out['source']['id'], 'sample_class': 'measured-aircraft'})
        out['estimate'] = self.catalog.create('estimate', {'name': 'Explicit assumption', 'configuration_id': out['configuration']['id'], 'configuration_revision': 1, 'basis': 'manual-assumption'})
        out['mission'] = self.catalog.create('mission', {'name': 'Owned payload search', 'occupants': 4, 'type_id': out['type']['id'], 'configuration_id': out['configuration']['id'], 'tail_id': out['tail']['id'], 'fuel_gallons': 20})
        return out

    def test_real_registry_integrates_all_kinds_with_actual_sqlite_crud(self):
        graph = self.graph()
        self.assertEqual(set(graph), catalog.KINDS)
        for kind, row in graph.items():
            with self.subTest(kind=kind):
                current = self.catalog.get(row['id'])
                normalized = models.validate_record(kind, current['data'])
                self.assertEqual(current['data'], normalized)
                updated = self.catalog.update(row['id'], {**normalized, 'notes': 'Edited'}, expected_revision=1)
                self.assertEqual(updated['revision'], 2)
        self.assertEqual(self.catalog.get(graph['tail']['id'])['data']['registration'], 'TEST-001')
        for kind in ['mission', 'observation', 'estimate', 'empty_record', 'tail', 'source', 'configuration', 'type']:
            self.catalog.delete(graph[kind]['id'], expected_revision=2)

    def test_schema_refusal_does_not_mutate_catalog(self):
        with self.assertRaises(catalog.InvalidRecord):
            self.catalog.create('configuration', {'type_id': ID, 'name': 'Out of scope', 'seat_count': 9})
        self.assertEqual(self.catalog.list('configuration')['catalog_revision'], 0)

    def test_empty_record_configuration_is_a_real_kind_checked_reference(self):
        graph = self.graph()
        with self.assertRaises(catalog.InvalidRecord):
            self.catalog.create('empty_record', {'tail_id': graph['tail']['id'], 'configuration_id': graph['source']['id'], 'configuration_revision': 1})

    def test_current_empty_record_must_match_tail_configuration_revision(self):
        graph = self.graph()
        tail = graph['tail']
        empty = self.catalog.create('empty_record', {**graph['empty_record']['data'], 'configuration_revision': 2})
        with self.assertRaises(catalog.InvalidRecord):
            self.catalog.update(tail['id'], {**tail['data'], 'current_empty_record_id': empty['id']}, expected_revision=1)

    def test_historical_observations_keep_their_tail_and_original_configuration(self):
        graph = self.graph()
        # Remove current mission preference, then explicitly date the old observation.
        self.catalog.delete(graph['mission']['id'], expected_revision=1)
        obs = graph['observation']
        self.catalog.update(obs['id'], {**obs['data'], 'airframe_context': 'historical', 'observed_on': '2025-01-01'}, expected_revision=1)
        config = self.catalog.create('configuration', configuration(type_id=graph['type']['id'], name='Later owned configuration'))
        tail = graph['tail']
        self.catalog.update(tail['id'], {**tail['data'], 'configuration_id': config['id']}, expected_revision=1)
        historical = self.catalog.get(obs['id'])['data']
        self.assertEqual(historical['tail_id'], tail['id'])
        self.assertEqual(historical['configuration_id'], graph['configuration']['id'])
        self.assertEqual(historical['airframe_context'], 'historical')


if __name__ == '__main__':
    unittest.main(verbosity=2)
