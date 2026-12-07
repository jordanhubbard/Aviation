"""Pure record-review identities. No store, actor authentication or source grant."""
from __future__ import annotations
import hashlib
import json

MAX_RECEIPT_BYTES=32768
MAX_RECORD_REVIEWS=4096


def encoded(value):
    return json.dumps(value,sort_keys=True,separators=(',',':'),ensure_ascii=False,allow_nan=False).encode('utf-8')


def digest(value):
    return hashlib.sha256(encoded(value)).hexdigest()


def subject(kind,record_id,data):
    return digest(dict(kind=kind,id=record_id,data={key:value for key,value in data.items() if key not in {'review','state'}}))
