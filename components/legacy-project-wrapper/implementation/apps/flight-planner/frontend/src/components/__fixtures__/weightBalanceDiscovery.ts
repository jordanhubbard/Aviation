/** Derived JSON-compatible data; preserve its owning schema or captured HTTP fixture. */
const data = {
  "plan": {
    "schema_version": "aviation/wb-discovery-plan@1",
    "input": {
      "type_id": "wb_1626a41281474a3a8c06659a257d6739",
      "expected_revision": 1,
      "variant": "",
      "maximum": 5
    },
    "type": {
      "id": "wb_1626a41281474a3a8c06659a257d6739",
      "kind": "type",
      "revision": 1,
      "icao": "Z8DJ",
      "name": "Owned discovery aircraft"
    },
    "source_plan": {
      "schema_version": "aviation/wb-source-plan@1",
      "icao": "Z8DJ",
      "purpose": "weight-balance",
      "maximum_installed_seats_scope": 8,
      "aircraft_scope_verified": false,
      "queries": [
        "\"Z8DJ\" \"Owned\" \"Owned discovery aircraft\" \"weight and balance\" \"empty weight\" filetype:pdf",
        "\"Z8DJ\" \"Owned\" \"Owned discovery aircraft\" \"weight and balance\" \"center of gravity\" filetype:pdf",
        "\"Z8DJ\" \"Owned\" \"Owned discovery aircraft\" \"pilot operating handbook\" \"loading\" filetype:pdf",
        "\"Z8DJ\" \"Owned\" \"Owned discovery aircraft\" \"fuel consumption\" \"cruise\" filetype:pdf"
      ],
      "candidate_only": true,
      "automatic_numeric_promotion": false
    },
    "limits": {
      "queries": 4,
      "results_per_query": 20,
      "candidates": 40,
      "search_response_bytes": 1048576,
      "source_requests": 24,
      "requests_per_host": 6,
      "candidate_attempts": 24,
      "links_per_page": 4,
      "pdf_bytes": 16777216,
      "html_bytes": 1048576,
      "source_bytes": 33554432,
      "deadline_seconds": 180,
      "host_interval_seconds": 1
    },
    "provider": {
      "configured": true,
      "provider": "SearXNG",
      "status": "configured"
    },
    "index_policy": "native-text-only-new-originals",
    "automatic_model_processing": false,
    "plan_sha256": "6909d3e167b2c6785f8fb0de12e26f16dfbb697089d9db3a434d1084043a0f8f"
  },
  "queued": {
    "id": "job_61410dd0ed314db09ea4b8c640dce3ff",
    "kind": "wb_discover",
    "state": "queued",
    "error": null,
    "created_at": "2026-12-06T15:02:37.251483+00:00",
    "updated_at": "2026-12-06T15:02:37.251492+00:00",
    "request": {
      "type_id": "wb_1626a41281474a3a8c06659a257d6739",
      "expected_revision": 1,
      "variant": "",
      "maximum": 5,
      "expected_plan_sha256": "6909d3e167b2c6785f8fb0de12e26f16dfbb697089d9db3a434d1084043a0f8f"
    },
    "type": {
      "id": "wb_1626a41281474a3a8c06659a257d6739",
      "kind": "type",
      "revision": 1,
      "icao": "Z8DJ",
      "name": "Owned discovery aircraft"
    },
    "has_result": false,
    "result": null
  },
  "completed": {
    "id": "job_61410dd0ed314db09ea4b8c640dce3ff",
    "kind": "wb_discover",
    "state": "completed",
    "error": null,
    "created_at": "2026-12-06T15:02:37.251483+00:00",
    "updated_at": "2026-12-06T15:02:37.443950+00:00",
    "request": {
      "type_id": "wb_1626a41281474a3a8c06659a257d6739",
      "expected_revision": 1,
      "variant": "",
      "maximum": 5,
      "expected_plan_sha256": "6909d3e167b2c6785f8fb0de12e26f16dfbb697089d9db3a434d1084043a0f8f"
    },
    "type": {
      "id": "wb_1626a41281474a3a8c06659a257d6739",
      "kind": "type",
      "revision": 1,
      "icao": "Z8DJ",
      "name": "Owned discovery aircraft"
    },
    "has_result": true,
    "result": {
      "icao": "Z8DJ",
      "candidates": [
        {
          "url": "https://owned-discovery.example/one.pdf",
          "title": "Owned one",
          "query": "\"Z8DJ\" \"Owned\" \"Owned discovery aircraft\" \"weight and balance\" \"empty weight\" filetype:pdf",
          "provider": "SearXNG",
          "purpose": "weight-balance",
          "maximum_installed_seats_scope": 8,
          "aircraft_match": "unverified"
        }
      ],
      "results": [
        {
          "url": "https://owned-discovery.example/one.pdf",
          "document_id": "doc_a678d3d27603408bace6fc32b05b9039",
          "sha256": "54014b35a9dbbc8b742570250f89fc60736bfa3df7f1b6a84f3004aeae361837",
          "status": "stored"
        }
      ],
      "unique_originals": 1,
      "batch_limit": 5,
      "limit_reached": false,
      "next_action": "Retain/index originals locally; review identity, seating, revision, rights, page/layout, units and applicability before proposing W&B candidates.",
      "candidate_attempts": 1,
      "attempt_limit": 24,
      "attempt_limit_reached": false,
      "plan": {
        "schema_version": "aviation/wb-source-plan@1",
        "icao": "Z8DJ",
        "purpose": "weight-balance",
        "maximum_installed_seats_scope": 8,
        "aircraft_scope_verified": false,
        "queries": [
          "\"Z8DJ\" \"Owned\" \"Owned discovery aircraft\" \"weight and balance\" \"empty weight\" filetype:pdf",
          "\"Z8DJ\" \"Owned\" \"Owned discovery aircraft\" \"weight and balance\" \"center of gravity\" filetype:pdf",
          "\"Z8DJ\" \"Owned\" \"Owned discovery aircraft\" \"pilot operating handbook\" \"loading\" filetype:pdf",
          "\"Z8DJ\" \"Owned\" \"Owned discovery aircraft\" \"fuel consumption\" \"cruise\" filetype:pdf"
        ],
        "candidate_only": true,
        "automatic_numeric_promotion": false
      },
      "queries_attempted": 4,
      "search_errors": [],
      "rejected_candidates": 0,
      "coverage": {
        "complete": false,
        "scope": "one-bounded-type-source-search",
        "source_request_attempts": 2,
        "consumed_source_body_bytes": 431,
        "hosts": 1,
        "maximum_host_request_attempts": 2,
        "bound_refusals": []
      },
      "limits": {
        "queries": 4,
        "results_per_query": 20,
        "candidates": 40,
        "search_response_bytes": 1048576,
        "source_requests": 24,
        "requests_per_host": 6,
        "candidate_attempts": 24,
        "links_per_page": 4,
        "pdf_bytes": 16777216,
        "html_bytes": 1048576,
        "source_bytes": 33554432,
        "deadline_seconds": 180,
        "host_interval_seconds": 1
      },
      "numeric_records_created": 0,
      "automatic_model_processing": false,
      "indexing": [
        {
          "document_id": "doc_a678d3d27603408bace6fc32b05b9039",
          "sha256": "54014b35a9dbbc8b742570250f89fc60736bfa3df7f1b6a84f3004aeae361837",
          "status": "partial",
          "action": "native-indexed",
          "index_identity": "730e2f495b527c11f3ad25b6693de1c631c6bb72119bddf24fbde7228ff63511",
          "representative_document_id": null,
          "error": null
        }
      ],
      "index_policy": "native-text-only-new-originals"
    }
  },
  "page": {
    "scope": "weight-balance-discovery-jobs",
    "items": [
      {
        "id": "job_61410dd0ed314db09ea4b8c640dce3ff",
        "kind": "wb_discover",
        "state": "completed",
        "error": null,
        "created_at": "2026-12-06T15:02:37.251483+00:00",
        "updated_at": "2026-12-06T15:02:37.443950+00:00",
        "request": {
          "type_id": "wb_1626a41281474a3a8c06659a257d6739",
          "expected_revision": 1,
          "variant": "",
          "maximum": 5,
          "expected_plan_sha256": "6909d3e167b2c6785f8fb0de12e26f16dfbb697089d9db3a434d1084043a0f8f"
        },
        "type": {
          "id": "wb_1626a41281474a3a8c06659a257d6739",
          "kind": "type",
          "revision": 1,
          "icao": "Z8DJ",
          "name": "Owned discovery aircraft"
        },
        "has_result": true
      }
    ],
    "next_offset": null
  }
};
export default data;
