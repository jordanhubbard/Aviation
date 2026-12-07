"""Private W&B storage over an injected aircraft-library connection boundary.

No path, factory, environment, provider or credential is selected here. Callers
must authenticate before constructing this adapter and supply a pure domain
validator. This module provides persistence invariants, not flight eligibility.
"""
from __future__ import annotations

from contextlib import contextmanager
from datetime import datetime, timezone
import json
import math
import re
import sqlite3
import uuid

from . import weight_balance_reviews as reviews

KINDS = frozenset({'type', 'configuration', 'tail', 'empty_record', 'source',
                   'observation', 'estimate', 'mission'})
MAX_REVISION = 2**63 - 1
MAX_PAYLOAD = 131072
MAX_DEPENDENTS = 4096
# field: (target kind, required). Domain-specific value validation is injected.
REFERENCES = {
    'configuration': {'type_id': ('type', True)},
    'tail': {'configuration_id': ('configuration', True),
             'current_empty_record_id': ('empty_record', False)},
    'empty_record': {'tail_id': ('tail', True),
                     'configuration_id': ('configuration', True)},
    'observation': {'configuration_id': ('configuration', True),
                    'source_id': ('source', True), 'tail_id': ('tail', False),
                    'empty_record_id': ('empty_record', False)},
    'estimate': {'configuration_id': ('configuration', True)},
    'mission': {'type_id': ('type', False), 'configuration_id': ('configuration', False),
                'tail_id': ('tail', False)},
}


class CatalogError(Exception):
    pass


class InvalidRecord(CatalogError, ValueError):
    pass


class MissingRecord(CatalogError, LookupError):
    pass


class RecordConflict(CatalogError):
    pass


class CatalogWorkLimit(CatalogError):
    """A mutation cannot validate all affected references inside its work bound."""


class CatalogUnavailable(CatalogError):
    pass


class CatalogSchemaError(CatalogUnavailable):
    pass


class UnconfirmedWrite(CatalogError):
    """A storage/commit failure cannot establish whether mutation persisted."""


def identifier(value):
    if not isinstance(value, str) or not re.fullmatch(r'wb_[0-9a-f]{32}', value):
        raise InvalidRecord('Invalid W&B record identifier')
    return value


def revision(value):
    if type(value) is not int or not 1 <= value <= MAX_REVISION:
        raise InvalidRecord('A positive W&B record revision is required')
    return value


def payload(value):
    """Bound structured JSON before making a serialized/caller-owned copy."""
    if type(value) is not dict:
        raise InvalidRecord('A W&B record must be an object')
    pending = [(value, 0)]
    count = budget = 0
    while pending:
        item, depth = pending.pop()
        count += 1
        if count > 8192 or depth > 16:
            raise InvalidRecord('W&B record structure is too large')
        if type(item) is dict:
            if len(item) + len(pending) > 8192 - count:
                raise InvalidRecord('W&B record structure is too large')
            for key in item:
                try:
                    if type(key) is not str or len(key.encode('utf-8')) > 128:
                        raise InvalidRecord('Invalid W&B field name')
                    budget += len(key.encode('utf-8')) + 3
                except UnicodeError as error:
                    raise InvalidRecord('Invalid W&B field encoding') from error
            pending.extend((child, depth + 1) for child in item.values())
        elif type(item) is list:
            if len(item) + len(pending) > 8192 - count:
                raise InvalidRecord('W&B record structure is too large')
            pending.extend((child, depth + 1) for child in item)
        elif type(item) is str:
            if len(item) > MAX_PAYLOAD:
                raise InvalidRecord('W&B record text is too large')
            try:
                budget += len(item.encode('utf-8')) + 2
            except UnicodeError as error:
                raise InvalidRecord('Invalid W&B text encoding') from error
        elif type(item) is float:
            if not math.isfinite(item):
                raise InvalidRecord('W&B values must be finite')
        elif type(item) is int:
            if abs(item) > MAX_REVISION:
                raise InvalidRecord('W&B integer is out of range')
        elif item is not None and type(item) is not bool:
            raise InvalidRecord('Unsupported W&B value')
        budget += 2
        if budget > MAX_PAYLOAD:
            raise InvalidRecord('W&B record is too large')
    try:
        encoded = json.dumps(value, sort_keys=True, separators=(',', ':'), allow_nan=False)
    except (ValueError, TypeError, UnicodeError, RecursionError) as error:
        raise InvalidRecord('Invalid W&B record encoding') from error
    if len(encoded.encode('utf-8')) > MAX_PAYLOAD:
        raise InvalidRecord('W&B record is too large')
    return encoded


class Catalog:
    def __init__(self, connection_factory, validate):
        if not callable(connection_factory) or not callable(validate):
            raise InvalidRecord('An injected connection and domain validator are required')
        self.connect, self.validate = connection_factory, validate
        self._migrate()

    def _migrate(self):
        try:
            with self.connect() as connection:
                connection.execute('PRAGMA foreign_keys=ON')
                connection.execute('BEGIN IMMEDIATE')
                tables = {r[0] for r in connection.execute(
                    "SELECT name FROM sqlite_master WHERE type='table' AND name GLOB 'wb_catalog_*'")}
                initial = {'wb_catalog_schema', 'wb_catalog_records', 'wb_catalog_edges'}
                expected = initial | {'wb_catalog_reviews'}
                if not tables:
                    statements = [
                        'CREATE TABLE wb_catalog_schema (singleton INTEGER PRIMARY KEY CHECK(singleton=1), version INTEGER NOT NULL, generation INTEGER NOT NULL CHECK(generation>=0))',
                        'INSERT INTO wb_catalog_schema VALUES (1,2,0)',
                        'CREATE TABLE wb_catalog_reviews (sequence INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, record_id TEXT NOT NULL, record_revision INTEGER NOT NULL, value TEXT NOT NULL, integrity_sha256 TEXT NOT NULL, recorded_at TEXT NOT NULL)',
                        'CREATE INDEX wb_catalog_reviews_record ON wb_catalog_reviews(record_id,sequence DESC)',
                        "CREATE TABLE wb_catalog_records (id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('type','configuration','tail','empty_record','source','observation','estimate','mission')), revision INTEGER NOT NULL CHECK(revision>0), payload TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)",
                        'CREATE TABLE wb_catalog_edges (source_id TEXT NOT NULL REFERENCES wb_catalog_records(id) ON DELETE CASCADE, target_id TEXT NOT NULL REFERENCES wb_catalog_records(id) ON DELETE RESTRICT, PRIMARY KEY(source_id,target_id))',
                        'CREATE INDEX wb_catalog_edges_target ON wb_catalog_edges(target_id)',
                        "CREATE UNIQUE INDEX wb_catalog_tail_registration ON wb_catalog_records(json_extract(payload,'$.registration') COLLATE NOCASE) WHERE kind='tail'",
                        "CREATE UNIQUE INDEX wb_catalog_type_icao ON wb_catalog_records(json_extract(payload,'$.icao') COLLATE NOCASE) WHERE kind='type'",
                    ]
                    for statement in statements:
                        connection.execute(statement)
                else:
                    if tables not in (initial,expected):
                        raise CatalogSchemaError('Incomplete W&B feature schema')
                    rows = connection.execute('SELECT singleton,version,generation FROM wb_catalog_schema').fetchall()
                    if (len(rows) != 1 or rows[0][0] != 1 or rows[0][1] not in (1,2)
                            or type(rows[0][2]) is not int or not 0 <= rows[0][2] <= MAX_REVISION):
                        raise CatalogSchemaError('Unsupported W&B feature schema')
                    version=rows[0][1]
                    if (version==1 and tables!=initial) or (version==2 and tables!=expected):
                        raise CatalogSchemaError('Incomplete W&B review schema')
                    if version==1:
                        connection.execute('CREATE TABLE wb_catalog_reviews (sequence INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, record_id TEXT NOT NULL, record_revision INTEGER NOT NULL, value TEXT NOT NULL, integrity_sha256 TEXT NOT NULL, recorded_at TEXT NOT NULL)')
                        connection.execute('CREATE INDEX wb_catalog_reviews_record ON wb_catalog_reviews(record_id,sequence DESC)')
                        connection.execute('UPDATE wb_catalog_schema SET version=2 WHERE singleton=1')
                    connection.execute('SELECT sequence,id,record_id,record_revision,value,integrity_sha256,recorded_at FROM wb_catalog_reviews LIMIT 0')
                    connection.execute('SELECT id,kind,revision,payload,created_at,updated_at FROM wb_catalog_records LIMIT 0')
                    connection.execute('SELECT source_id,target_id FROM wb_catalog_edges LIMIT 0')
        except CatalogError:
            raise
        except Exception as error:
            raise CatalogSchemaError('W&B catalog migration could not be confirmed') from error

    @contextmanager
    def _write(self):
        try:
            with self.connect() as connection:
                connection.execute('PRAGMA foreign_keys=ON')
                if connection.execute('PRAGMA foreign_keys').fetchone()[0] != 1:
                    raise CatalogUnavailable('W&B references cannot be enforced')
                connection.execute('BEGIN IMMEDIATE')
                if self._generation(connection) >= MAX_REVISION:
                    raise RecordConflict('W&B catalog revision is exhausted')
                try:
                    yield connection
                except sqlite3.IntegrityError as error:
                    # Only a statement failure that successfully rolls back is
                    # a known conflict. Commit/rollback failures escape below.
                    raise RecordConflict('W&B record conflicts with stored data') from error
        except CatalogError:
            raise
        except Exception as error:
            raise UnconfirmedWrite('The W&B change could not be confirmed; review records before retrying') from error

    @contextmanager
    def _read(self):
        try:
            with self.connect() as connection:
                connection.execute('BEGIN')
                yield connection
        except CatalogError:
            raise
        except Exception as error:
            raise CatalogUnavailable('W&B catalog is unavailable') from error

    @staticmethod
    def _generation(connection):
        row = connection.execute('SELECT generation FROM wb_catalog_schema WHERE singleton=1').fetchone()
        if row is None or type(row[0]) is not int or not 0 <= row[0] <= MAX_REVISION:
            raise CatalogSchemaError('W&B catalog revision is unavailable')
        return row[0]

    @staticmethod
    def _row(connection, key):
        row = connection.execute('SELECT id,kind,revision,payload,created_at,updated_at FROM wb_catalog_records WHERE id=?', (key,)).fetchone()
        if row is None:
            raise MissingRecord('W&B record was not found')
        names = ['id', 'kind', 'revision', 'payload', 'created_at', 'updated_at']
        value = dict(zip(names, row))
        try:
            if value['kind'] not in KINDS:
                raise ValueError('unknown stored kind')
            revision(value['revision'])
            value['data'] = json.loads(payload(json.loads(value.pop('payload'))))
        except (ValueError, TypeError, UnicodeError, RecursionError) as error:
            raise CatalogUnavailable('Stored W&B data is invalid') from error
        return value

    def _normal(self, row):
        try:return {**row,'data':self.validate(row['kind'],row['data'])}
        except (ValueError,TypeError) as error:raise CatalogUnavailable('Stored W&B review data is invalid') from error

    def _reference_values(self, connection, row, cache=None):
        cache={} if cache is None else cache
        result=[]
        for key,kind in sorted(self._reference_pairs(row['kind'],row['data'])):
            if key not in cache:cache[key]=self._normal(self._row(connection,key))
            target=cache[key]
            if target['kind']!=kind:raise CatalogUnavailable('Stored review reference has an unexpected kind')
            result.append(dict(id=key,kind=kind,revision=target['revision'],subject_sha256=reviews.subject(kind,key,target['data'])))
        return result

    @staticmethod
    def _receipt(connection,key):
        raw=connection.execute('SELECT id,record_id,record_revision,CASE WHEN length(CAST(value AS BLOB))<=? THEN value ELSE NULL END,integrity_sha256,recorded_at FROM wb_catalog_reviews WHERE id=?',
                               (reviews.MAX_RECEIPT_BYTES,key)).fetchone()
        if raw is None:return None
        try:
            if raw[3] is None:raise ValueError('Oversized receipt')
            value=json.loads(raw[3])
            if (reviews.digest(value)!=raw[4] or set(value)!={'id','record_id','kind','record_revision','subject_sha256','review','references','recorded_at'}
                    or (value['id'],value['record_id'],value['record_revision'],value['recorded_at'])!=(raw[0],raw[1],raw[2],raw[5])):
                raise ValueError('Receipt mapping or integrity mismatch')
            if value['review']['receipt_id']!=key or value['review']['subject_sha256']!=value['subject_sha256']:
                raise ValueError('Receipt binding mismatch')
            return dict(value,integrity_sha256=raw[4])
        except (ValueError,TypeError,KeyError,UnicodeError,RecursionError) as error:
            raise CatalogUnavailable('W&B review receipt is invalid') from error

    def _review_status(self, connection, row, cache=None):
        row=self._normal(row);review=row['data'].get('review')
        if review is None:return 'none'
        key=review.get('receipt_id');expected=review.get('subject_sha256')
        if key is None or expected is None:return 'unbound'
        receipt=self._receipt(connection,key)
        if receipt is None:return 'unbound'
        if (receipt['record_id']!=row['id'] or receipt['kind']!=row['kind'] or receipt['record_revision']>row['revision']
                or receipt['subject_sha256']!=reviews.subject(row['kind'],row['id'],row['data']) or receipt['review']!=review):
            return 'stale'
        current=self._reference_values(connection,row,cache)
        values=lambda items:[(item['id'],item['kind'],item['subject_sha256']) for item in items]
        if values(receipt['references'])!=values(current):return 'stale'
        return 'current'

    def _view(self, connection, key, include_review_status=False):
        row=self._row(connection,key)
        if include_review_status:
            cache={};row=self._normal(row)
            row['review_status']=self._review_status(connection,row,cache)
            row['review_candidate']=dict(subject_sha256=reviews.subject(row['kind'],key,row['data']),references=self._reference_values(connection,row,cache))
        return {**row,'catalog_revision':self._generation(connection)}

    def _prepare(self, kind, data):
        if not isinstance(kind, str) or kind not in KINDS:
            raise InvalidRecord('Unknown W&B record kind')
        original = json.loads(payload(data))
        try:
            normalized = self.validate(kind, original)
        except (ValueError, TypeError) as error:
            raise InvalidRecord('W&B domain validation refused the record') from error
        encoded = payload(normalized)
        data = json.loads(encoded)
        # Identity uniqueness is a storage invariant; domain normalization is
        # performed by the mandatory validator, not guessed by this adapter.
        if kind in {'type', 'tail'}:
            field = 'icao' if kind == 'type' else 'registration'
            if not isinstance(data.get(field), str) or not data[field].strip():
                raise InvalidRecord('W&B identity is required')
        return data, encoded, self._reference_pairs(kind, data)

    @staticmethod
    def _reference_pairs(kind, data):
        refs = []
        for field, (target_kind, required) in REFERENCES.get(kind, {}).items():
            value = data.get(field)
            if value is None:
                if required:
                    raise InvalidRecord('A required W&B reference is missing')
                continue
            refs.append((identifier(value), target_kind))
        sources = data.get('source_ids', [])
        if (type(sources) is not list or len(sources) > 64
                or any(not isinstance(value, str) for value in sources)
                or len(set(sources)) != len(sources)):
            raise InvalidRecord('Invalid W&B source references')
        refs.extend((identifier(value), 'source') for value in sources)
        return set(refs)

    def _references(self, connection, kind, key, data, refs):
        related = {}
        for target, expected_kind in refs:
            if target == key:
                raise InvalidRecord('A W&B record cannot reference itself')
            try:
                value = self._row(connection, target)
            except MissingRecord as error:
                raise InvalidRecord('A referenced W&B record was not found') from error
            if value['kind'] != expected_kind:
                raise InvalidRecord('A W&B reference has the wrong kind')
            related[target] = value
        tail_id, empty_id = data.get('tail_id'), data.get('current_empty_record_id')
        if kind == 'tail' and empty_id:
            empty = related[empty_id]['data']
            if empty['tail_id'] != key:
                raise InvalidRecord('The empty record belongs to another tail')
            if empty.get('configuration_id') != data['configuration_id']:
                raise InvalidRecord('The current empty record belongs to another configuration')
            if (empty.get('configuration_revision') is not None
                    and data.get('configuration_revision') != empty['configuration_revision']):
                raise InvalidRecord('The current empty record uses another configuration revision')
        current_binding = kind == 'mission' or (kind == 'observation' and data.get('airframe_context', 'current') == 'current')
        if current_binding and tail_id and data.get('configuration_id'):
            if related[tail_id]['data']['configuration_id'] != data['configuration_id']:
                raise InvalidRecord('The tail belongs to another configuration')
        if kind == 'observation' and data.get('empty_record_id'):
            empty = related[data['empty_record_id']]['data']
            if not tail_id or empty['tail_id'] != tail_id:
                raise InvalidRecord('The observation empty record belongs to another tail')
            if empty.get('configuration_id') != data['configuration_id']:
                raise InvalidRecord('The observation empty record belongs to another configuration')
            if (empty.get('configuration_revision') is not None
                    and data.get('configuration_revision') != empty['configuration_revision']):
                raise InvalidRecord('The observation empty record uses another configuration revision')

        if kind == 'mission' and data.get('type_id'):
            config_id = data.get('configuration_id')
            if not config_id and tail_id:
                config_id = related[tail_id]['data']['configuration_id']
            if config_id and self._row(connection, config_id)['data']['type_id'] != data['type_id']:
                raise InvalidRecord('The mission configuration belongs to another type')

    def _incoming(self, connection, key):
        rows=connection.execute('SELECT source_id FROM wb_catalog_edges WHERE target_id=? ORDER BY source_id LIMIT ?',
                                (key,MAX_DEPENDENTS+1)).fetchall()
        if len(rows)>MAX_DEPENDENTS:
            raise CatalogWorkLimit('Too many affected W&B references for one mutation')
        for row in rows:
            dependent = self._row(connection, row[0])
            self._references(connection, dependent['kind'], dependent['id'], dependent['data'],
                             self._reference_pairs(dependent['kind'], dependent['data']))

    @staticmethod
    def _edges(connection, key, refs):
        connection.execute('DELETE FROM wb_catalog_edges WHERE source_id=?', (key,))
        connection.executemany('INSERT INTO wb_catalog_edges VALUES (?,?)',
                               [(key, target) for target in sorted({target for target, _ in refs})])

    def create(self, kind, data, *, include_review_status=False):
        data, encoded, refs = self._prepare(kind, data)
        key, stamp = 'wb_' + uuid.uuid4().hex, datetime.now(timezone.utc).isoformat()
        with self._write() as connection:
            self._references(connection, kind, key, data, refs)
            connection.execute('INSERT INTO wb_catalog_records VALUES (?,?,1,?,?,?)',
                               (key, kind, encoded, stamp, stamp))
            self._edges(connection, key, refs)
            self._incoming(connection, key)
            connection.execute('UPDATE wb_catalog_schema SET generation=generation+1 WHERE singleton=1')
            return self._view(connection,key,include_review_status)

    def get(self, key, *, include_review_status=False):
        identifier(key)
        with self._read() as connection:
            return self._view(connection,key,include_review_status)

    def list(self, kind, *, limit=50, offset=0, query=None, type_id=None, configuration_id=None, include_review_status=False):
        if not isinstance(kind, str) or kind not in KINDS or type(limit) is not int or not 1 <= limit <= 100 or type(offset) is not int or not 0 <= offset <= 1000000:
            raise InvalidRecord('Invalid W&B catalog page')
        where, args = ['kind=?'], [kind]
        if query is not None:
            if (not isinstance(query,str) or len(query)>128
                    or any(ord(char)<32 or ord(char)==127 for char in query)):
                raise InvalidRecord('Invalid W&B catalog search')
            query=query.strip().casefold()
            if query:
                where.append("instr(wb_catalog_casefold(COALESCE(json_extract(payload,'$.icao'),'') || ' ' || COALESCE(json_extract(payload,'$.registration'),'') || ' ' || COALESCE(json_extract(payload,'$.name'),'') || ' ' || COALESCE(json_extract(payload,'$.title'),'') || ' ' || COALESCE(json_extract(payload,'$.variant'),'')),?)>0")
                args.append(query)
        for field,value in [('type_id',type_id),('configuration_id',configuration_id)]:
            if value is not None:
                identifier(value)
                where.append("json_extract(payload,'$."+field+"')=?")
                args.append(value)
        with self._read() as connection:
            if query:
                connection.create_function('wb_catalog_casefold',1,lambda value:value.casefold(),deterministic=True)
            rows = connection.execute('SELECT id FROM wb_catalog_records WHERE '+' AND '.join(where)+' ORDER BY id LIMIT ? OFFSET ?',
                                      (*args, limit+1, offset)).fetchall()
            items=[self._row(connection,row[0]) for row in rows[:limit]]
            if include_review_status:
                cache={}
                for row in items:row['review_status']=self._review_status(connection,row,cache)
            return dict(items=items,next_offset=offset+limit if len(rows)>limit else None,
                        catalog_revision=self._generation(connection))

    def review(self, key, *, expected_revision, expected_subject_sha256, expected_references, reviewer, method, note):
        identifier(key);revision(expected_revision)
        payload(dict(subject=expected_subject_sha256,references=expected_references))
        if (not isinstance(expected_subject_sha256,str) or not re.fullmatch(r'[0-9a-f]{64}',expected_subject_sha256)
                or not isinstance(expected_references,list) or len(expected_references)>68):
            raise InvalidRecord('An exact review candidate binding is required')
        try:
            for ref in expected_references:
                if set(ref)!={'id','kind','revision','subject_sha256'} or ref['kind'] not in KINDS:raise ValueError()
                identifier(ref['id']);revision(ref['revision'])
                if not isinstance(ref['subject_sha256'],str) or not re.fullmatch(r'[0-9a-f]{64}',ref['subject_sha256']):raise ValueError()
        except (TypeError,ValueError,KeyError) as error:raise InvalidRecord('Invalid review reference binding') from error
        if len({ref['id'] for ref in expected_references})!=len(expected_references):raise InvalidRecord('Repeated review reference binding')
        # The injected domain validator admits attribution before a write boundary.
        sample=self._normal(self.get(key))
        stamp=datetime.now(timezone.utc).isoformat();receipt_id='wbr_'+uuid.uuid4().hex
        claim=dict(reviewer=reviewer,method=method,note=note,reviewed_at=stamp,receipt_id=receipt_id,
                   subject_sha256=reviews.subject(sample['kind'],key,sample['data']))
        self._prepare(sample['kind'],{**sample['data'],'state':'reviewed','review':claim})
        with self._write() as connection:
            current=self._normal(self._row(connection,key))
            if current['revision']!=expected_revision or current['revision']==MAX_REVISION:
                raise RecordConflict('The record changed before review')
            if connection.execute('SELECT 1 FROM wb_catalog_reviews WHERE record_id=? LIMIT 1 OFFSET ?',
                                  (key,reviews.MAX_RECORD_REVIEWS-1)).fetchone() is not None:
                raise CatalogWorkLimit('Review history capacity reached')
            claim['subject_sha256']=reviews.subject(current['kind'],key,current['data'])
            data,encoded,refs=self._prepare(current['kind'],{**current['data'],'state':'reviewed','review':claim})
            self._references(connection,current['kind'],key,data,refs)
            references=self._reference_values(connection,current)
            values=lambda items:sorted((item['id'],item['kind'],item['subject_sha256']) for item in items)
            if claim['subject_sha256']!=expected_subject_sha256 or values(references)!=values(expected_references):
                raise RecordConflict('Values or references changed before review')
            event=dict(id=receipt_id,record_id=key,kind=current['kind'],record_revision=current['revision']+1,
                       subject_sha256=claim['subject_sha256'],review=data['review'],references=references,recorded_at=stamp)
            value=reviews.encoded(event)
            if len(value)>reviews.MAX_RECEIPT_BYTES:raise CatalogWorkLimit('Review receipt exceeds its byte bound')
            connection.execute('INSERT INTO wb_catalog_reviews(id,record_id,record_revision,value,integrity_sha256,recorded_at) VALUES (?,?,?,?,?,?)',
                               (receipt_id,key,event['record_revision'],value.decode('utf-8'),reviews.digest(event),stamp))
            connection.execute('UPDATE wb_catalog_records SET payload=?,revision=revision+1,updated_at=? WHERE id=?',(encoded,stamp,key))
            self._edges(connection,key,refs);self._incoming(connection,key)
            connection.execute('UPDATE wb_catalog_schema SET generation=generation+1 WHERE singleton=1')
            return self._view(connection,key,True)

    def review_history(self,key,*,limit=20,offset=0):
        identifier(key)
        if type(limit) is not int or not 1<=limit<=100 or type(offset) is not int or not 0<=offset<=1000000:
            raise InvalidRecord('Invalid W&B review history page')
        with self._read() as connection:
            present=connection.execute('SELECT 1 FROM wb_catalog_records WHERE id=?',(key,)).fetchone() is not None
            rows=connection.execute('SELECT id FROM wb_catalog_reviews WHERE record_id=? ORDER BY sequence DESC LIMIT ? OFFSET ?',
                                    (key,limit+1,offset)).fetchall()
            if not present and not rows and not connection.execute('SELECT 1 FROM wb_catalog_reviews WHERE record_id=? LIMIT 1',(key,)).fetchone():
                raise MissingRecord('No record or review history exists')
            return dict(items=[self._receipt(connection,row[0]) for row in rows[:limit]],record_present=present,
                        next_offset=offset+limit if len(rows)>limit else None,catalog_revision=self._generation(connection))

    def mission_fuel_snapshot(self, mission_id, expected_revision, *, rate_record_id=None, rate_expected_revision=None):
        """At most four current records in one read generation; no source/provider IO."""
        identifier(mission_id);revision(expected_revision)
        if (rate_record_id is None) != (rate_expected_revision is None):
            raise InvalidRecord('Rate record and expected revision must be supplied together')
        if rate_record_id is not None:
            identifier(rate_record_id);revision(rate_expected_revision)
        with self._read() as connection:
            return self._mission_fuel_snapshot(connection,mission_id,expected_revision,rate_record_id=rate_record_id,rate_expected_revision=rate_expected_revision)

    def _mission_fuel_snapshot(self, connection, mission_id, expected_revision, *, rate_record_id=None, rate_expected_revision=None):
        identifier(mission_id);revision(expected_revision)
        if (rate_record_id is None) != (rate_expected_revision is None):
            raise InvalidRecord('Rate record and expected revision must be supplied together')
        if rate_record_id is not None:
            identifier(rate_record_id);revision(rate_expected_revision)
        def read(key, kind):
            row=self._row(connection,key)
            if row['kind']!=kind:raise InvalidRecord('Unexpected mission fuel record kind')
            try:row['data']=self.validate(kind,row['data'])
            except (ValueError,TypeError) as error:raise CatalogUnavailable('Stored mission fuel data is invalid') from error
            return row
        mission=read(mission_id,'mission')
        if mission['revision']!=expected_revision:raise RecordConflict('The mission changed before fuel planning')
        data=mission['data'];context={}
        if data.get('tail_id'):context['tail']=read(data['tail_id'],'tail')
        tail_data=context.get('tail',{}).get('data',{})
        config_id=data.get('configuration_id') or tail_data.get('configuration_id')
        if data.get('configuration_id') and tail_data and config_id!=tail_data['configuration_id']:
            raise RecordConflict('The mission aircraft context changed')
        if config_id:context['configuration']=read(config_id,'configuration')
        config_data=context.get('configuration',{}).get('data',{})
        type_id=data.get('type_id') or config_data.get('type_id')
        if data.get('type_id') and config_data and type_id!=config_data['type_id']:
            raise RecordConflict('The mission aircraft type changed')
        if type_id:context['type']=read(type_id,'type')
        rate=None
        if rate_record_id is not None:
            if data.get('fuel_burn_gph') is not None:raise InvalidRecord('Choose a mission rate or a linked record rate, not both')
            rate=next((row for row in context.values() if row['id']==rate_record_id),None)
            if rate is None:raise InvalidRecord('A rate must belong to the exact linked mission aircraft context')
            if rate['revision']!=rate_expected_revision:raise RecordConflict('The selected rate record changed')
        return dict(catalog_revision=self._generation(connection),mission=mission,rate_record=rate,context=context)

    def loading_snapshot(self, mission_id, expected_revision, *, rate_record_id=None, rate_expected_revision=None):
        """One saved tail/empty/loading context; no source or flight admission."""
        identifier(mission_id);revision(expected_revision)
        if (rate_record_id is None)!=(rate_expected_revision is None):
            raise InvalidRecord('Rate record and expected revision must be supplied together')
        if rate_record_id is not None:identifier(rate_record_id);revision(rate_expected_revision)
        with self._read() as connection:
            return self._loading_snapshot(connection,mission_id,expected_revision,
                rate_record_id=rate_record_id,rate_expected_revision=rate_expected_revision)

    def _loading_snapshot(self, connection, mission_id, expected_revision, *, rate_record_id=None, rate_expected_revision=None):
        """Private already-open loading capture; shared validation remains mandatory."""
        result=self._mission_fuel_snapshot(connection,mission_id,expected_revision,
            rate_record_id=rate_record_id,rate_expected_revision=rate_expected_revision)
        return self._loading_empty(connection,result)

    def _loading_empty(self, connection, result):
        """Shared actual-tail/current-empty binding check on an existing reader."""
        tail=result['context'].get('tail');config=result['context'].get('configuration')
        empty=None
        if tail and config and tail['data']['configuration_revision']!=config['revision']:
            raise RecordConflict('The tail configuration revision changed')
        if tail and tail['data'].get('current_empty_record_id'):
            empty=self._normal(self._row(connection,tail['data']['current_empty_record_id']))
            if (empty['kind']!='empty_record' or config is None
                    or empty['data']['tail_id']!=tail['id']
                    or empty['data']['configuration_id']!=config['id']
                    or empty['data']['configuration_revision']!=config['revision']
                    or tail['data']['configuration_revision']!=config['revision']):
                raise RecordConflict('The current tail empty/configuration binding changed')
        result['empty_record']=empty
        return result

    def _target_loading_snapshot(self, connection, mission_id, expected_revision, target, *,
            rate_record_id=None,rate_expected_revision=None,rate_policy='mission-inputs',mission_row=None):
        """Proposed planning context over real records, never a catalog mutation."""
        identifier(mission_id);revision(expected_revision)
        if (type(target) is not dict or set(target)!={'kind','id','expected_revision'}
                or not isinstance(target['kind'],str) or target['kind'] not in {'tail','configuration'}):
            raise InvalidRecord('An exact real loading target is required')
        identifier(target['id']);revision(target['expected_revision'])
        if (rate_record_id is None)!=(rate_expected_revision is None):
            raise InvalidRecord('Rate record and expected revision must be paired')
        if rate_record_id is not None:identifier(rate_record_id);revision(rate_expected_revision)
        if not isinstance(rate_policy,str) or rate_policy not in {'mission-inputs','candidate-cruise-rate'}:
            raise InvalidRecord('An explicit candidate rate policy is required')
        mission=self._normal(self._row(connection,mission_id) if mission_row is None else mission_row)
        if mission['id']!=mission_id or mission['kind']!='mission':raise InvalidRecord('A saved mission is required')
        if mission['revision']!=expected_revision:raise RecordConflict('The mission changed before target planning')
        data=dict(mission['data'])
        if data['calculation_mode']!='planning':raise InvalidRecord('Proposed target contexts are planning only')
        selected=self._normal(self._row(connection,target['id']))
        if selected['kind']!=target['kind']:raise InvalidRecord('The selected target has another kind')
        if selected['revision']!=target['expected_revision']:raise RecordConflict('The selected loading target changed')
        def related(key,kind):
            try:row=self._normal(self._row(connection,key))
            except MissingRecord as error:raise CatalogUnavailable('A stored target reference is missing') from error
            if row['kind']!=kind:raise CatalogUnavailable('A stored target reference has another kind')
            return row
        context={}
        if selected['kind']=='tail':
            context['tail']=selected
            config=related(selected['data']['configuration_id'],'configuration')
        else:config=selected
        context['configuration']=config
        aircraft=related(config['data']['type_id'],'type')
        context['type']=aircraft
        source_target={key:data[key] for key in ['type_id','configuration_id','tail_id']}
        data.update(type_id=aircraft['id'],configuration_id=config['id'],
            tail_id=selected['id'] if selected['kind']=='tail' else None,
            occupant_seat_ids=[],baggage_station_weights_lb={},fuel_states=[],takeoff_progress=None)
        mission={**mission,'data':self.validate('mission',data)}
        rate=None
        if rate_record_id is not None:
            if data['fuel_burn_gph'] is not None:raise InvalidRecord('Choose a mission rate or linked rate, not both')
            rate=next((row for row in context.values() if row['id']==rate_record_id),None)
            if rate is None:raise InvalidRecord('The rate must belong to the proposed target context')
            if rate['revision']!=rate_expected_revision:raise RecordConflict('The selected rate record changed')
        elif rate_policy=='candidate-cruise-rate' and data['fuel_input_mode']=='duration':
            if data['fuel_burn_gph'] is not None:raise InvalidRecord('Clear the mission GPH before selecting a candidate cruise rate')
            rate=next((row for kind in ['tail','configuration','type'] if (row:=context.get(kind)) is not None
                and row['data']['state'] in {'entered','reviewed'} and row['data']['fuel_burn_phase']=='cruise'
                and row['data']['fuel_burn_gph'] is not None),None)
        result=dict(catalog_revision=self._generation(connection),mission=mission,context=context,rate_record=rate)
        try:return self._loading_empty(connection,result),source_target
        except MissingRecord as error:raise CatalogUnavailable('A stored target empty record is missing') from error

    def _loading_candidates(self,connection,*,kinds,limit,after_kind=None,after_id=None,type_id=None):
        """Bounded real target page in tail-first then ASCII-ID order."""
        if (type(kinds) not in (list,tuple) or not 1<=len(kinds)<=2
                or any(not isinstance(kind,str) or kind not in {'tail','configuration'} for kind in kinds)
                or len(set(kinds))!=len(kinds) or type(limit) is not int or not 1<=limit<=4):
            raise InvalidRecord('A bounded unique loading candidate page is required')
        if (after_kind is None)!=(after_id is None):raise InvalidRecord('Candidate cursor fields must be paired')
        if after_kind is not None:
            if after_kind not in kinds:raise InvalidRecord('Cursor kind is outside the candidate scope')
            identifier(after_id)
        if type_id is not None:identifier(type_id)
        ordered=[kind for kind in ['tail','configuration'] if kind in kinds]
        keys=[]
        for kind in ordered:
            if after_kind is not None and ordered.index(kind)<ordered.index(after_kind):continue
            clauses=["r.kind=?","COALESCE(json_extract(r.payload,'$.state'),'draft') NOT IN ('archived','rejected')"]
            parameters=[kind]
            if kind==after_kind:
                clauses.append('r.id>?');parameters.append(after_id)
            if type_id is not None:
                if kind=='configuration':clauses.append("json_extract(r.payload,'$.type_id')=?")
                else:clauses.append("EXISTS (SELECT 1 FROM wb_catalog_records cfg WHERE cfg.id=json_extract(r.payload,'$.configuration_id') AND cfg.kind='configuration' AND json_extract(cfg.payload,'$.type_id')=?)")
                parameters.append(type_id)
            parameters.append(limit+1-len(keys))
            rows=connection.execute('SELECT r.id FROM wb_catalog_records r WHERE '+' AND '.join(clauses)+' ORDER BY r.id LIMIT ?',parameters).fetchall()
            keys.extend(row[0] for row in rows)
            if len(keys)>limit:break
        records=[]
        for key in keys[:limit]:
            try:
                identifier(key);records.append(self._normal(self._row(connection,key)))
            except InvalidRecord as error:raise CatalogUnavailable('Stored candidate identity is invalid') from error
        return dict(records=records,has_more=len(keys)>limit)

    def cohort_snapshot(self, configuration_id, *, record_limit=4096, byte_limit=4194304):
        """One read-transaction graph for bounded type-estimate derivation.

        A limit refuses completeness explicitly; no mean may be derived from it.
        This does not select or inspect a document/provider or verify source use.
        """
        identifier(configuration_id)
        if (type(record_limit) is not int or not 1 <= record_limit <= 4096
                or type(byte_limit) is not int or not 1024 <= byte_limit <= 4194304):
            raise InvalidRecord('Invalid W&B snapshot bounds')
        with self._read() as connection:
            return self._cohort_snapshot(connection,configuration_id,record_limit=record_limit,byte_limit=byte_limit)

    def _cohort_snapshot(self, connection, configuration_id, *, record_limit=4096, byte_limit=4194304):
        """Private already-open snapshot boundary; public validation is shared."""
        identifier(configuration_id)
        if (type(record_limit) is not int or not 1 <= record_limit <= 4096
                or type(byte_limit) is not int or not 1024 <= byte_limit <= 4194304):
            raise InvalidRecord('Invalid W&B snapshot bounds')
        config = self._row(connection, configuration_id)
        if config['kind'] != 'configuration':
            raise InvalidRecord('A cohort snapshot requires a configuration')
        generation = self._generation(connection)
        result = dict(configuration_id=configuration_id, catalog_revision=generation,
                      complete=False, records=[], reason=None,
                      limits=dict(records=record_limit, bytes=byte_limit))
        initial = connection.execute(
            "SELECT id FROM wb_catalog_records WHERE kind IN ('observation','estimate') AND json_extract(payload,'$.configuration_id')=? ORDER BY id LIMIT ?",
            (configuration_id, record_limit + 1)).fetchall()
        if len(initial) >= record_limit:
            result['reason'] = 'record-limit'
            return result
        pending = [configuration_id] + [row[0] for row in initial]
        seen, encoded_bytes = set(), 0
        while pending:
            key = pending.pop()
            if key in seen:
                continue
            if len(seen) >= record_limit:
                result['reason'] = 'record-limit'
                return result
            row = self._row(connection, key)
            encoded_bytes += len(json.dumps(row, ensure_ascii=False, allow_nan=False).encode('utf-8'))
            if encoded_bytes > byte_limit:
                result['reason'] = 'byte-limit'
                return result
            seen.add(key)
            result['records'].append(row)
            # References are bounded by the validated record, not an
            # unbounded incoming-edge scan. Resolve even cycles just once.
            pending.extend(target for target, _ in self._reference_pairs(row['kind'], row['data']) if target not in seen)
        result['records'].sort(key=lambda row: row['id'])
        result.update(complete=True, reason=None)
        return result

    def update(self, key, data, *, expected_revision, include_review_status=False):
        identifier(key)
        revision(expected_revision)
        # Validate without acquiring a write connection; the kind is re-read
        # under the writer lock so a stale edit cannot replace another record.
        payload(data)
        current = self.get(key)
        data, encoded, refs = self._prepare(current['kind'], data)
        with self._write() as connection:
            current = self._row(connection, key)
            if current['revision'] != expected_revision or current['revision'] == MAX_REVISION:
                raise RecordConflict('W&B record changed; reload before saving')
            self._references(connection, current['kind'], key, data, refs)
            connection.execute('UPDATE wb_catalog_records SET payload=?,revision=revision+1,updated_at=? WHERE id=?',
                               (encoded, datetime.now(timezone.utc).isoformat(), key))
            self._edges(connection, key, refs)
            self._incoming(connection, key)
            connection.execute('UPDATE wb_catalog_schema SET generation=generation+1 WHERE singleton=1')
            return self._view(connection,key,include_review_status)

    def delete(self, key, *, expected_revision):
        identifier(key)
        revision(expected_revision)
        with self._write() as connection:
            current = self._row(connection, key)
            if current['revision'] != expected_revision:
                raise RecordConflict('W&B record changed; reload before deleting')
            if connection.execute('SELECT 1 FROM wb_catalog_edges WHERE target_id=? LIMIT 1', (key,)).fetchone():
                raise RecordConflict('W&B record is still referenced')
            connection.execute('DELETE FROM wb_catalog_records WHERE id=?', (key,))
            connection.execute('UPDATE wb_catalog_schema SET generation=generation+1 WHERE singleton=1')
            return dict(id=key, deleted=True, catalog_revision=self._generation(connection))
