/** Derived JSON-compatible data; preserve its owning schema or captured HTTP fixture. */
const data = {
  "complete": {
    "schema_version": "aviation/wb-numeric-candidates@1",
    "planning_only": true,
    "candidate_only": true,
    "automatic_numeric_promotion": false,
    "source_admission": "not-evaluated",
    "flight_eligibility": "ineligible",
    "request": {
      "type_id": "wb_9b4b2d97a24f41e4af3291d336630eb0",
      "expected_revision": 1,
      "document_id": "doc_99999999999999999999999999999999",
      "expected_sha256": "252fa6d091f9ab92008f3cb2036c63824bffc84ba68a8714cce51c73b795a75f",
      "expected_index_identity": "3df0a15ee75b18f9e528e809ac5506eb231630d4f8d4319d43dda43b376c60d3",
      "pages": null,
      "after_page": 0
    },
    "limits": {
      "pages": 10,
      "page_bytes": 262144,
      "text_bytes": 1048576,
      "lines": 4096,
      "line_characters": 4096,
      "facts": 128
    },
    "type": {
      "id": "wb_9b4b2d97a24f41e4af3291d336630eb0",
      "revision": 1,
      "icao": "Z8NC",
      "name": "Owned numeric source aircraft"
    },
    "document": {
      "id": "doc_99999999999999999999999999999999",
      "sha256": "252fa6d091f9ab92008f3cb2036c63824bffc84ba68a8714cce51c73b795a75f",
      "index_identity": "3df0a15ee75b18f9e528e809ac5506eb231630d4f8d4319d43dda43b376c60d3",
      "page_count": 2,
      "context": {
        "title": "Owned numeric source",
        "kind": "OTHER",
        "variant": "Owned variant",
        "revision": "A",
        "serial_applicability": "",
        "scope": "type",
        "notes": "",
        "tails": []
      }
    },
    "facts": [
      {
        "id": "wbf_16e3cb0f1511758d83f078cfe37348c6",
        "page": 1,
        "page_label": "1",
        "passage_id": 1,
        "method": "native-text",
        "start": 20,
        "end": 32,
        "document_text_offset": 20,
        "raw_number": "453.59237",
        "raw_unit": "kg",
        "quote": "Basic empty weight: 453.59237 kg",
        "context": "Basic empty weight: 453.59237 kg\nEmpty arm: -25.4 mm\n",
        "context_truncated": false,
        "canonical": {
          "value": 1000.0,
          "decimal": "1000",
          "numerator": "1000",
          "denominator": "1",
          "unit": "lb",
          "dimension": "mass",
          "warnings": []
        },
        "field_hints": [
          {
            "kind": "empty-condition",
            "field": "empty_weight_lb"
          }
        ],
        "warnings": [],
        "review_status": "unreviewed"
      },
      {
        "id": "wbf_3ceb626babaa61ca7d32508de160c4ea",
        "page": 1,
        "page_label": "1",
        "passage_id": 1,
        "method": "native-text",
        "start": 44,
        "end": 52,
        "document_text_offset": 44,
        "raw_number": "-25.4",
        "raw_unit": "mm",
        "quote": "Empty arm: -25.4 mm",
        "context": "Basic empty weight: 453.59237 kg\nEmpty arm: -25.4 mm\nInstalled seats: 4\n",
        "context_truncated": false,
        "canonical": {
          "value": -1.0,
          "decimal": "-1",
          "numerator": "-1",
          "denominator": "1",
          "unit": "in",
          "dimension": "length",
          "warnings": []
        },
        "field_hints": [
          {
            "kind": "empty-condition",
            "field": "empty_position.arm_in"
          }
        ],
        "warnings": [],
        "review_status": "unreviewed"
      },
      {
        "id": "wbf_b5cf12aebc2e1fa498e6264966223c50",
        "page": 1,
        "page_label": "1",
        "passage_id": 1,
        "method": "native-text",
        "start": 70,
        "end": 71,
        "document_text_offset": 70,
        "raw_number": "4",
        "raw_unit": "seats",
        "quote": "Installed seats: 4",
        "context": "Empty arm: -25.4 mm\nInstalled seats: 4\nFuel consumption: 9 US gal/h",
        "context_truncated": false,
        "canonical": {
          "value": 4,
          "decimal": "4",
          "numerator": "4",
          "denominator": "1",
          "unit": "count",
          "dimension": "count",
          "warnings": []
        },
        "field_hints": [
          {
            "kind": "configuration",
            "field": "seat_count"
          }
        ],
        "warnings": [],
        "review_status": "unreviewed"
      },
      {
        "id": "wbf_462862888bd05d8ce17101d710fa9371",
        "page": 1,
        "page_label": "1",
        "passage_id": 1,
        "method": "native-text",
        "start": 90,
        "end": 100,
        "document_text_offset": 90,
        "raw_number": "9",
        "raw_unit": "US gal/h",
        "quote": "Fuel consumption: 9 US gal/h",
        "context": "Installed seats: 4\nFuel consumption: 9 US gal/h",
        "context_truncated": false,
        "canonical": {
          "value": 9.0,
          "decimal": "9",
          "numerator": "9",
          "denominator": "1",
          "unit": "USgal/h",
          "dimension": "rate",
          "warnings": [
            "total-aircraft-fuel-rate-basis-unverified"
          ]
        },
        "field_hints": [
          {
            "kind": "fuel-rate",
            "field": "fuel_burn_gph"
          }
        ],
        "warnings": [
          "total-aircraft-fuel-rate-basis-unverified"
        ],
        "review_status": "unreviewed"
      }
    ],
    "pages": [
      {
        "page": 1,
        "eligible_passages": 1,
        "refused_passages": 0,
        "limitations": []
      },
      {
        "page": 2,
        "eligible_passages": 1,
        "refused_passages": 0,
        "limitations": [
          "ambiguous-or-unsupported-unit",
          "unparsed-numeric-layout-or-units"
        ]
      }
    ],
    "next_after_page": null,
    "limitations": [
      "aircraft-variant-rights-units-and-layout-require-review",
      "no-sample-class-or-independent-aircraft-inferred"
    ],
    "fingerprint": "2903702b42d4edbcf265cbf93b9412fee4345e3fb18022649f7524d5a01d09a2",
    "status": "candidates",
    "coverage_complete": false,
    "numeric_records_created": 0
  },
  "empty": {
    "schema_version": "aviation/wb-numeric-candidates@1",
    "planning_only": true,
    "candidate_only": true,
    "automatic_numeric_promotion": false,
    "source_admission": "not-evaluated",
    "flight_eligibility": "ineligible",
    "request": {
      "type_id": "wb_9b4b2d97a24f41e4af3291d336630eb0",
      "expected_revision": 1,
      "document_id": "doc_99999999999999999999999999999999",
      "expected_sha256": "252fa6d091f9ab92008f3cb2036c63824bffc84ba68a8714cce51c73b795a75f",
      "expected_index_identity": "3df0a15ee75b18f9e528e809ac5506eb231630d4f8d4319d43dda43b376c60d3",
      "pages": [
        2
      ],
      "after_page": 0
    },
    "limits": {
      "pages": 10,
      "page_bytes": 262144,
      "text_bytes": 1048576,
      "lines": 4096,
      "line_characters": 4096,
      "facts": 128
    },
    "type": {
      "id": "wb_9b4b2d97a24f41e4af3291d336630eb0",
      "revision": 1,
      "icao": "Z8NC",
      "name": "Owned numeric source aircraft"
    },
    "document": {
      "id": "doc_99999999999999999999999999999999",
      "sha256": "252fa6d091f9ab92008f3cb2036c63824bffc84ba68a8714cce51c73b795a75f",
      "index_identity": "3df0a15ee75b18f9e528e809ac5506eb231630d4f8d4319d43dda43b376c60d3",
      "page_count": 2,
      "context": {
        "title": "Owned numeric source",
        "kind": "OTHER",
        "variant": "Owned variant",
        "revision": "A",
        "serial_applicability": "",
        "scope": "type",
        "notes": "",
        "tails": []
      }
    },
    "facts": [],
    "pages": [
      {
        "page": 2,
        "eligible_passages": 1,
        "refused_passages": 0,
        "limitations": [
          "ambiguous-or-unsupported-unit",
          "unparsed-numeric-layout-or-units"
        ]
      }
    ],
    "next_after_page": null,
    "limitations": [
      "aircraft-variant-rights-units-and-layout-require-review",
      "no-sample-class-or-independent-aircraft-inferred"
    ],
    "fingerprint": "08da3754de4565b43c285d62bfe4e013d1afc0f5e7ddbe01109a7c0924c200cd",
    "status": "no-candidates",
    "coverage_complete": false,
    "numeric_records_created": 0
  },
  "indeterminate": {
    "schema_version": "aviation/wb-numeric-candidates@1",
    "planning_only": true,
    "candidate_only": true,
    "automatic_numeric_promotion": false,
    "source_admission": "not-evaluated",
    "flight_eligibility": "ineligible",
    "request": {
      "type_id": "wb_9b4b2d97a24f41e4af3291d336630eb0",
      "expected_revision": 1,
      "document_id": "doc_99999999999999999999999999999999",
      "expected_sha256": "252fa6d091f9ab92008f3cb2036c63824bffc84ba68a8714cce51c73b795a75f",
      "expected_index_identity": "3df0a15ee75b18f9e528e809ac5506eb231630d4f8d4319d43dda43b376c60d3",
      "pages": null,
      "after_page": 0
    },
    "limits": {
      "pages": 10,
      "page_bytes": 262144,
      "text_bytes": 1048576,
      "lines": 4096,
      "line_characters": 4096,
      "facts": 128
    },
    "type": {
      "id": "wb_9b4b2d97a24f41e4af3291d336630eb0",
      "revision": 1,
      "icao": "Z8NC",
      "name": "Owned numeric source aircraft"
    },
    "document": {
      "id": "doc_99999999999999999999999999999999",
      "sha256": "252fa6d091f9ab92008f3cb2036c63824bffc84ba68a8714cce51c73b795a75f",
      "index_identity": "3df0a15ee75b18f9e528e809ac5506eb231630d4f8d4319d43dda43b376c60d3"
    },
    "facts": [],
    "pages": [],
    "next_after_page": null,
    "limitations": [
      "candidate-verification-or-parse-budget-exhausted"
    ],
    "fingerprint": null,
    "status": "indeterminate",
    "coverage_complete": false,
    "numeric_records_created": 0
  }
};
export default data;
