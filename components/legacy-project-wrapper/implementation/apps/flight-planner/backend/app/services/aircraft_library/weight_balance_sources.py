"""Private planning cohort service over an explicitly injected maintained library.

No factories, environment selection, network, models, workers or flight grant.
The existing library alone verifies OCR/transcription/restriction provenance.
"""
from __future__ import annotations

from contextlib import contextmanager
from dataclasses import dataclass, fields
import hashlib
import os
import re
import sqlite3
import stat

from . import weight_balance_cohorts as cohorts
from . import weight_balance_reviews as reviews
from .weight_balance_catalog import CatalogUnavailable, InvalidRecord, RecordConflict, identifier, revision


class VerificationExhausted(RuntimeError):
    pass


@dataclass(frozen=True)
class ReadLimits:
    sqlite_bytes: int = 64 * 1024 * 1024
    rows: int = 100000
    vm_steps: int = 10000000
    value_bytes: int = 8 * 1024 * 1024
    documents: int = 32
    original_bytes: int = 256 * 1024 * 1024

    def __post_init__(self):
        ceilings = (64*1024*1024, 100000, 10000000, 8*1024*1024, 32, 256*1024*1024)
        for field, maximum in zip(fields(self), ceilings):
            value = getattr(self, field.name)
            if type(value) is not int or not 1 <= value <= maximum:
                raise ValueError('Read limits may only lower the private verification ceilings')


class _Cursor:
    def __init__(self, cursor, reader):
        self.cursor, self.reader = cursor, reader

    def fetchone(self):
        try:
            row = self.cursor.fetchone()
        except sqlite3.Error as error:
            self.reader.translate(error)
        if row is not None:
            self.reader.rows += 1
            self.reader.bytes += sum(
                len(value.encode('utf-8')) if isinstance(value, str) else
                len(value) if isinstance(value, bytes) else 8 for value in row
            )
            if self.reader.rows > self.reader.limits.rows:
                raise VerificationExhausted('sqlite-row-budget')
            if self.reader.bytes > self.reader.limits.sqlite_bytes:
                raise VerificationExhausted('sqlite-byte-budget')
        return row

    def __iter__(self):
        while (row := self.fetchone()) is not None:
            yield row

    def fetchall(self):
        # Deliberately do not call sqlite fetchall before applying the budget.
        return list(self)


class _Reader:
    def __init__(self, connection, limits):
        self.connection, self.limits = connection, limits
        self.rows = self.bytes = self.steps = self.original_bytes = 0
        self.quantum = min(1000, limits.vm_steps)

    def progress(self):
        self.steps += self.quantum
        return self.steps >= self.limits.vm_steps

    @staticmethod
    def translate(error):
        if getattr(error, 'sqlite_errorcode', None) in (sqlite3.SQLITE_TOOBIG, sqlite3.SQLITE_INTERRUPT):
            raise VerificationExhausted('sqlite-value-or-vm-budget') from error
        raise error

    def execute(self, sql, parameters=()):
        if not sql.lstrip().upper().startswith('SELECT '):
            raise RuntimeError('Source verification permits SELECT only')
        # Reserve a full callback interval per statement: short prepared
        # statements must not evade a cumulative VM bound through rounding.
        self.steps += self.quantum
        if self.steps > self.limits.vm_steps:
            raise VerificationExhausted('sqlite-vm-budget')
        try:
            return _Cursor(self.connection.execute(sql, parameters), self)
        except sqlite3.Error as error:
            self.translate(error)

    def original(self, store, digest):
        if not isinstance(digest,str) or not re.fullmatch(r'[0-9a-f]{64}',digest):
            raise ValueError('Invalid retained original digest')
        path = store.objects / (digest + '.pdf')
        descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        try:
            before = os.fstat(descriptor)
            if not stat.S_ISREG(before.st_mode):
                raise ValueError('Retained original is not a regular file')
            if before.st_size > 100 * 1024 * 1024:
                raise ValueError('Retained original exceeds the library limit')
            if self.original_bytes + before.st_size > self.limits.original_bytes:
                raise VerificationExhausted('original-byte-budget')
            actual = hashlib.sha256()
            while chunk := os.read(descriptor, 1024 * 1024):
                self.original_bytes += len(chunk)
                if self.original_bytes > self.limits.original_bytes:
                    raise VerificationExhausted('original-byte-budget')
                actual.update(chunk)
            after = os.fstat(descriptor)
            current = path.lstat()
            signature = lambda value: (value.st_dev, value.st_ino, value.st_size, value.st_mtime_ns, value.st_ctime_ns)
            if (signature(before) != signature(after) or signature(after) != signature(current)
                    or actual.hexdigest() != digest):
                raise ValueError('Retained original changed or failed integrity')
        finally:
            os.close(descriptor)


class _Admission:
    def __init__(self, store, catalog, reader, snapshot):
        self.store, self.catalog, self.reader = store, catalog, reader
        self.records = {row['id']: row for row in snapshot['records']}
        self.documents, self.pages, self.statuses = {}, {}, {}
        self.document_ids = set()
        self.reference_cache = {}

    def receipt(self, row):
        key = row['id']
        if key not in self.statuses:
            if row['data']['state'] != 'reviewed':
                self.statuses[key] = None
            elif self.catalog._review_status(self.reader, row, self.reference_cache) != 'current':
                self.statuses[key] = None
            else:
                self.statuses[key] = self.catalog._receipt(self.reader, row['data']['review']['receipt_id'])['integrity_sha256']
        return self.statuses[key]

    def record(self, row, config):
        required = [config, row]
        empty_id = row['data'].get('empty_record_id')
        if empty_id:
            required.append(self.records[empty_id])
        receipts = []
        for target in required:
            receipt = self.receipt(target)
            if receipt is None:
                return cohorts.SourceAdmission(False, None, 'current-issued-review-required:' + target['kind'])
            receipts.append([target['id'], receipt])
        return cohorts.SourceAdmission(True, reviews.digest(receipts), 'current-issued-value-bindings')

    def document(self, source):
        data = source['data']
        key = data['document_id']
        if key not in self.documents:
            if key not in self.document_ids:
                if len(self.document_ids) >= self.reader.limits.documents:
                    raise VerificationExhausted('document-count-budget')
                self.document_ids.add(key)
            row = self.reader.execute('SELECT * FROM documents WHERE id=?', (key,)).fetchone()
            if row is None:
                raise ValueError('document-missing')
            import json
            metadata = json.loads(row['metadata'])
            if row['status'] not in {'indexed', 'partial'} or not row['extraction']:
                raise ValueError('document-not-indexed')
            if row['sha256'] != data['document_sha256']:
                raise ValueError('document-or-index-pin-mismatch')
            self.reader.original(self.store, row['sha256'])
            identity = self.store.index_identity(key, connection=self.reader)
            self.documents[key] = (row, metadata, identity)
        row, metadata, identity = self.documents[key]
        if data['document_sha256'] != row['sha256'] or data['document_index_identity'] != identity:
            raise ValueError('document-or-index-pin-mismatch')
        return row, metadata, identity

    def source(self, source, row, config):
        data, value = source['data'], row['data']
        receipt = self.receipt(source)
        if receipt is None:
            return cohorts.SourceAdmission(False, None, 'current-issued-source-review-required')
        if data['document_id'] is None:
            manual = ((row['kind'] == 'estimate' and value['basis'] == 'manual-assumption')
                      or (row['kind'] == 'observation' and value['sample_class'] == 'manual-assumption'))
            if data['source_kind'] == 'manual-entry' and manual:
                return cohorts.SourceAdmission(True, reviews.digest([source['id'], receipt]), 'explicit-manual-reference-only')
            return cohorts.SourceAdmission(False, None, 'retained-document-required')
        if data['document_index_identity'] is None or data['page'] is None:
            return cohorts.SourceAdmission(False, None, 'source-index-and-page-required')
        try:
            document, metadata, identity = self.document(source)
            import json
            page_count=json.loads(document['extraction']).get('page_count')
            if type(page_count) is not int or not 1 <= data['page'] <= page_count <= 1500:
                raise ValueError('source-page-has-no-indexed-evidence')
            type_row = self.records[config['data']['type_id']]
            icao = type_row['data']['icao']
            if data['icao'] != icao or document['icao'] != icao or metadata['icao'] != icao:
                raise ValueError('source-type-applicability-mismatch')
            variant = metadata.get('variant')
            if variant and variant != config['data']['variant']:
                raise ValueError('source-variant-applicability-mismatch')
            if data['document_revision'] and data['document_revision'] != metadata.get('revision'):
                raise ValueError('source-document-revision-mismatch')
            tail = self.records.get(value.get('tail_id'))
            registration = tail['data']['registration'] if tail else None
            if ((data['registrations'] and registration not in data['registrations'])
                    or (metadata.get('tails') and registration not in metadata['tails'])
                    or (metadata.get('scope') == 'aircraft' and not metadata.get('tails'))):
                raise ValueError('source-tail-applicability-mismatch')
            serial = metadata.get('serial_applicability')
            if serial and (tail is None or tail['data']['serial_number'] != serial):
                raise ValueError('source-serial-applicability-unresolved')
            page_key = (document['id'], data['page'])
            if page_key not in self.pages:
                from .ocr_reviews import enrich_passages
                passages = [dict(p) for p in self.reader.execute(
                    'SELECT rowid AS passage_id,* FROM passages WHERE document_id=? AND page=? ORDER BY rowid',
                    page_key)]
                self.pages[page_key] = enrich_passages(self.reader, passages, source_order=True)
            passages = self.pages[page_key]
            if not passages:
                raise ValueError('source-page-has-no-indexed-evidence')
            method = data['extraction_method']
            from .ocr_reviews import VerifiedOCR
            from .transcriptions import VerifiedTranscription
            eligible = [
                passage for passage in passages if passage.get('text', '').strip()
                and not passage.get('source_limit', {}).get('original_image_only')
                and ((method == 'native-text' and passage['method'] == 'text'
                      and not passage.get('ocr_review') and not passage.get('transcription_review'))
                     or (method == 'ocr' and isinstance(passage.get('ocr_review'), VerifiedOCR))
                     or (method == 'reviewed-transcription'
                         and isinstance(passage.get('transcription_review'), VerifiedTranscription)))
            ]
            if not eligible:
                raise ValueError('source-page-method-or-restriction-refused')
            binding = dict(source_id=source['id'], source_receipt=receipt, document_id=document['id'],
                           sha256=document['sha256'], index_identity=identity, metadata=metadata,
                           page=data['page'], method=method, passages=eligible)
            return cohorts.SourceAdmission(True, reviews.digest(binding), 'retained-source-association-for-planning')
        except (ValueError, OSError, KeyError, TypeError, RecursionError) as error:
            # No raw document text, paths or internal ledger errors in the result.
            reason = str(error)
            known = {'document-missing', 'document-not-indexed', 'document-or-index-pin-mismatch',
                     'source-type-applicability-mismatch', 'source-variant-applicability-mismatch',
                     'source-document-revision-mismatch', 'source-tail-applicability-mismatch',
                     'source-serial-applicability-unresolved', 'source-page-has-no-indexed-evidence',
                     'source-page-method-or-restriction-refused'}
            return cohorts.SourceAdmission(False, None, reason if reason in known else 'source-integrity-or-availability-refused')


@contextmanager
def _library_read(store):
    try:
        with store.connection() as connection:
            yield connection
    except sqlite3.Error as error:
        raise CatalogUnavailable('Library cohort storage is unavailable') from error


def derive_library_cohort(store, catalog, configuration_id, *, expected_revision=None, limits=None, fuel_phase='cruise', fuel_conditions=None):
    """Private request-owned planning read; caller owns authentication/exposure."""
    identifier(configuration_id)
    if expected_revision is not None:revision(expected_revision)
    limits = ReadLimits() if limits is None else limits
    if not isinstance(limits, ReadLimits):
        raise InvalidRecord('Explicit private read limits are required')
    if catalog.connect != store.connection:
        raise InvalidRecord('The catalog must belong to the injected library Store')
    with _library_read(store) as connection:
        connection.execute('PRAGMA query_only=ON')
        connection.execute('BEGIN')
        reader = _Reader(connection, limits)
        old_limit = connection.setlimit(sqlite3.SQLITE_LIMIT_LENGTH, limits.value_bytes)
        connection.set_progress_handler(reader.progress, reader.quantum)
        generation = configuration_revision = None
        try:
            generation = catalog._generation(reader)
            config=catalog._row(reader,configuration_id)
            if config['kind']!='configuration':raise InvalidRecord('A configuration is required')
            configuration_revision=config['revision']
            if expected_revision is not None and configuration_revision!=expected_revision:
                raise RecordConflict('The selected configuration changed before derivation')
            snapshot = catalog._cohort_snapshot(reader, configuration_id)
            admission = _Admission(store, catalog, reader, snapshot)
            result=cohorts.derive_cohort(snapshot, admit_source=admission.source,
                                         admit_record=admission.record, fuel_phase=fuel_phase,
                                         fuel_conditions=fuel_conditions)
            return dict(result,schema_version='aviation/wb-cohort@1',configuration_revision=configuration_revision)
        except VerificationExhausted as error:
            # Use the same closed indeterminate result shape as the pure engine,
            # with a known generation whenever the first bounded read obtained it.
            if generation is None or configuration_revision is None:
                raise CatalogUnavailable('Catalog/configuration binding verification exhausted') from error
            snapshot = dict(complete=False, configuration_id=configuration_id,
                            catalog_revision=generation, reason='library-verification:' + str(error))
            result=cohorts.derive_cohort(snapshot, admit_source=lambda *args: None,
                                         admit_record=lambda *args: None,
                                         fuel_phase=fuel_phase, fuel_conditions=fuel_conditions)
            return dict(result,schema_version='aviation/wb-cohort@1',configuration_revision=configuration_revision)
        except sqlite3.Error as error:
            raise CatalogUnavailable('Library cohort storage is unavailable') from error
        finally:
            connection.set_progress_handler(None, 0)
            connection.setlimit(sqlite3.SQLITE_LIMIT_LENGTH, old_limit)
