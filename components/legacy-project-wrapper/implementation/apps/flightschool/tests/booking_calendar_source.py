"""Isolated source seam: no Flask import, database, provider or full template render."""
import ast
import importlib.util
import json
import os
from pathlib import Path
import re
import sys
from types import SimpleNamespace
import unittest

APP = Path(os.environ.get('AVIATION_BOOKING_SOURCE', Path(__file__).resolve().parents[1]))
SCRIPTS = Path(__file__).resolve().parents[3] / 'scripts'
LABEL = '</ScRiPt><script>globalThis.injected = true</script>\"\'&<> café \u2028\u2029'


def source_blocks():
    tree = ast.parse((APP / 'app/routes/booking.py').read_text())
    route, = [n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == 'create_booking']
    setup, = [n for n in route.body if isinstance(n, ast.Assign) and
              any(isinstance(t, ast.Name) and t.id == 'booking_blocks' for t in n.targets)]
    loops = [n for n in route.body if isinstance(n, ast.For) and isinstance(n.iter, ast.Name)
             and n.iter.id in {'aircraft_bookings', 'instructor_bookings'}]
    if len(loops) != 2:
        raise AssertionError('two source block builders required')
    # Fail closed if the selected seam grows effects beyond appending data and
    # formatting timestamps. The rest of the route is never compiled or invoked.
    for node in ast.walk(ast.Module(body=[setup, *loops], type_ignores=[])):
        if isinstance(node, (ast.Import, ast.ImportFrom, ast.With, ast.Try, ast.Lambda,
                             ast.FunctionDef, ast.ClassDef, ast.Await, ast.NamedExpr)):
            raise AssertionError('source seam changed')
        if isinstance(node, ast.Call) and not (
            isinstance(node.func, ast.Name) and node.func.id == 'format_datetime' or
            isinstance(node.func, ast.Attribute) and node.func.attr == 'append' and
            isinstance(node.func.value, ast.Name) and node.func.value.id == 'booking_blocks'
        ):
            raise AssertionError('unexpected source seam call')
    booking = SimpleNamespace(aircraft_id=41, instructor_id=72,
                              start_time='2026-11-23T10:00:00Z', end_time='2026-11-23T11:00:00Z',
                              aircraft=SimpleNamespace(registration=LABEL),
                              instructor=SimpleNamespace(full_name=LABEL))
    scope = {'__builtins__': {}, 'aircraft_bookings': [booking], 'instructor_bookings': [booking],
             'format_datetime': lambda value: value}
    exec(compile(ast.Module(body=[setup, *loops], type_ignores=[]), '<booking-data-seam>', 'exec'), scope)
    returns = [n for n in route.body if isinstance(n, ast.Return) and isinstance(n.value, ast.Call)
               and isinstance(n.value.func, ast.Name) and n.value.func.id == 'render_template']
    call, = returns
    argument, = [k.value for k in call.value.keywords if k.arg == 'booking_blocks']
    # This shape is also the old source regression control. No arbitrary route
    # expression is evaluated to obtain template inputs.
    if isinstance(argument, ast.Name) and argument.id == 'booking_blocks':
        handoff = scope['booking_blocks']
    elif (isinstance(argument, ast.Call) and isinstance(argument.func, ast.Attribute)
          and isinstance(argument.func.value, ast.Name) and argument.func.value.id == 'json'
          and argument.func.attr == 'dumps' and len(argument.args) == 1 and not argument.keywords
          and isinstance(argument.args[0], ast.Name) and argument.args[0].id == 'booking_blocks'):
        handoff = json.dumps(scope['booking_blocks'])
    else:
        raise AssertionError('unexpected template handoff')
    return scope['booking_blocks'], handoff


def parser():
    # Reuse the existing checksum-bound, pure-Python parser dependency loader.
    spec = importlib.util.spec_from_file_location('booking_template_dependencies', SCRIPTS / 'application_template_ast.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    home = Path(os.environ['AVIATION_AUDIT_TEMPLATE_HOME'])
    environment, _, lock, pins = module.load_parser(home)
    environment.globals.clear()
    environment.filters = {k: environment.filters[k] for k in ('tojson', 'safe')}
    return environment, lambda: module.artifact_pins(home, lock) == pins


class BookingDataTests(unittest.TestCase):
    def test_actual_block_builders_preserve_resource_identity_and_labels(self):
        blocks, _ = source_blocks()
        self.assertEqual([(b['type'], b['id']) for b in blocks], [('aircraft', 41), ('instructor', 72)])
        for block in blocks:
            self.assertEqual(set(block), {'type', 'id', 'start', 'end', 'title'})
            self.assertEqual(block['title'], LABEL + ' - Booked')
            self.assertEqual(block['start'], '2026-11-23T10:00:00Z')
            self.assertEqual(block['end'], '2026-11-23T11:00:00Z')

    def test_template_receives_structured_blocks(self):
        blocks, handoff = source_blocks()
        self.assertEqual(handoff, blocks)
        self.assertIsInstance(handoff, list)

    def test_actual_template_slot_roundtrips_script_closing_labels_as_data(self):
        blocks, handoff = source_blocks()
        text = (APP / 'app/templates/booking/book.html').read_text()
        matches = re.findall(r'const bookingBlocks = (\{\{[^\r\n]+\}\});', text)
        self.assertEqual(len(matches), 1, 'one actual booking data slot required')
        # Only this selected data expression is compiled/rendered. No includes,
        # application context, globals, helpers or external resources are loaded.
        environment, current = parser()
        expression = environment.from_string(matches[0])
        encoded = expression.render(booking_blocks=handoff)
        self.assertTrue(current())
        self.assertNotIn('<', encoded)
        self.assertNotIn('>', encoded)
        self.assertNotIn('&', encoded)
        self.assertEqual(json.loads(encoded), blocks)


if __name__ == '__main__':
    if sys.argv[1:] == ['--emit-fixture']:
        print(json.dumps(source_blocks()[0], ensure_ascii=True))
    else:
        unittest.main()
