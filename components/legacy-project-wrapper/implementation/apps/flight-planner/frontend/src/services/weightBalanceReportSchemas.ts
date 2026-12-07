/** Derived JSON-compatible data; preserve its owning schema or captured HTTP fixture. */
const schemas: Record<string, unknown> = {
  "numericCandidates": {
    "$defs": {
      "CandidateCanonical": {
        "additionalProperties": false,
        "properties": {
          "value": {
            "anyOf": [
              {
                "type": "integer"
              },
              {
                "type": "number"
              }
            ],
            "title": "Value"
          },
          "decimal": {
            "maxLength": 256,
            "minLength": 1,
            "title": "Decimal",
            "type": "string"
          },
          "numerator": {
            "pattern": "^-?(?:0|[1-9][0-9]{0,255})$",
            "title": "Numerator",
            "type": "string"
          },
          "denominator": {
            "pattern": "^[1-9][0-9]{0,255}$",
            "title": "Denominator",
            "type": "string"
          },
          "unit": {
            "enum": [
              "lb",
              "in",
              "lb-in",
              "USgal",
              "USgal/h",
              "count"
            ],
            "title": "Unit",
            "type": "string"
          },
          "dimension": {
            "enum": [
              "mass",
              "length",
              "moment",
              "volume",
              "rate",
              "count"
            ],
            "title": "Dimension",
            "type": "string"
          },
          "warnings": {
            "items": {
              "maxLength": 256,
              "minLength": 1,
              "type": "string"
            },
            "maxItems": 16,
            "title": "Warnings",
            "type": "array"
          }
        },
        "required": [
          "value",
          "decimal",
          "numerator",
          "denominator",
          "unit",
          "dimension",
          "warnings"
        ],
        "title": "CandidateCanonical",
        "type": "object"
      },
      "CandidateDocument": {
        "additionalProperties": false,
        "properties": {
          "id": {
            "pattern": "^doc_[0-9a-f]{32}$",
            "title": "Id",
            "type": "string"
          },
          "sha256": {
            "pattern": "^[0-9a-f]{64}$",
            "title": "Sha256",
            "type": "string"
          },
          "index_identity": {
            "pattern": "^[0-9a-f]{64}$",
            "title": "Index Identity",
            "type": "string"
          },
          "page_count": {
            "anyOf": [
              {
                "maximum": 1500,
                "minimum": 1,
                "type": "integer"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Page Count"
          },
          "context": {
            "anyOf": [
              {
                "$ref": "#/$defs/CandidateDocumentContext"
              },
              {
                "type": "null"
              }
            ],
            "default": null
          }
        },
        "required": [
          "id",
          "sha256",
          "index_identity"
        ],
        "title": "CandidateDocument",
        "type": "object"
      },
      "CandidateDocumentContext": {
        "additionalProperties": false,
        "properties": {
          "title": {
            "maxLength": 2000,
            "title": "Title",
            "type": "string"
          },
          "kind": {
            "maxLength": 2000,
            "title": "Kind",
            "type": "string"
          },
          "variant": {
            "maxLength": 2000,
            "title": "Variant",
            "type": "string"
          },
          "revision": {
            "maxLength": 2000,
            "title": "Revision",
            "type": "string"
          },
          "serial_applicability": {
            "maxLength": 2000,
            "title": "Serial Applicability",
            "type": "string"
          },
          "scope": {
            "maxLength": 2000,
            "title": "Scope",
            "type": "string"
          },
          "notes": {
            "maxLength": 2000,
            "title": "Notes",
            "type": "string"
          },
          "tails": {
            "items": {
              "maxLength": 12,
              "type": "string"
            },
            "maxItems": 100,
            "title": "Tails",
            "type": "array"
          }
        },
        "required": [
          "title",
          "kind",
          "variant",
          "revision",
          "serial_applicability",
          "scope",
          "notes",
          "tails"
        ],
        "title": "CandidateDocumentContext",
        "type": "object"
      },
      "CandidateFieldHint": {
        "additionalProperties": false,
        "properties": {
          "kind": {
            "enum": [
              "configuration",
              "empty-condition",
              "fuel-rate",
              "fuel-quantity"
            ],
            "title": "Kind",
            "type": "string"
          },
          "field": {
            "enum": [
              "weight_limits.takeoff_lb",
              "weight_limits.ramp_lb",
              "weight_limits.landing_lb",
              "weight_limits.zero_fuel_lb",
              "empty_weight_lb",
              "empty_position.arm_in",
              "empty_position.moment_lb_in",
              "fuel_burn_gph",
              "usable_capacity_gal",
              "seat_count"
            ],
            "title": "Field",
            "type": "string"
          }
        },
        "required": [
          "kind",
          "field"
        ],
        "title": "CandidateFieldHint",
        "type": "object"
      },
      "CandidatePage": {
        "additionalProperties": false,
        "properties": {
          "page": {
            "maximum": 1500,
            "minimum": 1,
            "title": "Page",
            "type": "integer"
          },
          "eligible_passages": {
            "maximum": 100000,
            "minimum": 0,
            "title": "Eligible Passages",
            "type": "integer"
          },
          "refused_passages": {
            "maximum": 100000,
            "minimum": 0,
            "title": "Refused Passages",
            "type": "integer"
          },
          "limitations": {
            "items": {
              "maxLength": 256,
              "minLength": 1,
              "type": "string"
            },
            "maxItems": 16,
            "title": "Limitations",
            "type": "array"
          }
        },
        "required": [
          "page",
          "eligible_passages",
          "refused_passages",
          "limitations"
        ],
        "title": "CandidatePage",
        "type": "object"
      },
      "CandidatePreviewRequest": {
        "additionalProperties": false,
        "properties": {
          "type_id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Type Id",
            "type": "string"
          },
          "expected_revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 1,
            "title": "Expected Revision",
            "type": "integer"
          },
          "document_id": {
            "pattern": "^doc_[0-9a-f]{32}$",
            "title": "Document Id",
            "type": "string"
          },
          "expected_sha256": {
            "pattern": "^[0-9a-f]{64}$",
            "title": "Expected Sha256",
            "type": "string"
          },
          "expected_index_identity": {
            "pattern": "^[0-9a-f]{64}$",
            "title": "Expected Index Identity",
            "type": "string"
          },
          "pages": {
            "anyOf": [
              {
                "items": {
                  "maximum": 1500,
                  "minimum": 1,
                  "type": "integer"
                },
                "maxItems": 10,
                "minItems": 1,
                "type": "array"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Pages"
          },
          "after_page": {
            "default": 0,
            "maximum": 1500,
            "minimum": 0,
            "title": "After Page",
            "type": "integer"
          }
        },
        "required": [
          "type_id",
          "expected_revision",
          "document_id",
          "expected_sha256",
          "expected_index_identity"
        ],
        "title": "CandidatePreviewRequest",
        "type": "object"
      },
      "CandidateQuantity": {
        "additionalProperties": false,
        "properties": {
          "id": {
            "pattern": "^wbf_[0-9a-f]{32}$",
            "title": "Id",
            "type": "string"
          },
          "page": {
            "maximum": 1500,
            "minimum": 1,
            "title": "Page",
            "type": "integer"
          },
          "page_label": {
            "maxLength": 128,
            "title": "Page Label",
            "type": "string"
          },
          "passage_id": {
            "maximum": 9007199254740991,
            "minimum": 1,
            "title": "Passage Id",
            "type": "integer"
          },
          "method": {
            "enum": [
              "native-text",
              "ocr",
              "reviewed-transcription"
            ],
            "title": "Method",
            "type": "string"
          },
          "start": {
            "maximum": 1048576,
            "minimum": 0,
            "title": "Start",
            "type": "integer"
          },
          "end": {
            "maximum": 1048576,
            "minimum": 1,
            "title": "End",
            "type": "integer"
          },
          "document_text_offset": {
            "maximum": 9007199254740991,
            "minimum": 0,
            "title": "Document Text Offset",
            "type": "integer"
          },
          "raw_number": {
            "maxLength": 96,
            "minLength": 1,
            "title": "Raw Number",
            "type": "string"
          },
          "raw_unit": {
            "maxLength": 64,
            "minLength": 1,
            "title": "Raw Unit",
            "type": "string"
          },
          "quote": {
            "maxLength": 4096,
            "title": "Quote",
            "type": "string"
          },
          "context": {
            "maxLength": 2048,
            "title": "Context",
            "type": "string"
          },
          "context_truncated": {
            "title": "Context Truncated",
            "type": "boolean"
          },
          "canonical": {
            "$ref": "#/$defs/CandidateCanonical"
          },
          "field_hints": {
            "items": {
              "$ref": "#/$defs/CandidateFieldHint"
            },
            "maxItems": 2,
            "title": "Field Hints",
            "type": "array"
          },
          "warnings": {
            "items": {
              "maxLength": 256,
              "minLength": 1,
              "type": "string"
            },
            "maxItems": 16,
            "title": "Warnings",
            "type": "array"
          },
          "review_status": {
            "const": "unreviewed",
            "title": "Review Status",
            "type": "string"
          }
        },
        "required": [
          "id",
          "page",
          "page_label",
          "passage_id",
          "method",
          "start",
          "end",
          "document_text_offset",
          "raw_number",
          "raw_unit",
          "quote",
          "context",
          "context_truncated",
          "canonical",
          "field_hints",
          "warnings",
          "review_status"
        ],
        "title": "CandidateQuantity",
        "type": "object"
      },
      "CandidateType": {
        "additionalProperties": false,
        "properties": {
          "id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Id",
            "type": "string"
          },
          "revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 1,
            "title": "Revision",
            "type": "integer"
          },
          "icao": {
            "pattern": "^[A-Z0-9]{2,4}$",
            "title": "Icao",
            "type": "string"
          },
          "name": {
            "anyOf": [
              {
                "maxLength": 256,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Name"
          }
        },
        "required": [
          "id",
          "revision",
          "icao",
          "name"
        ],
        "title": "CandidateType",
        "type": "object"
      },
      "CandidateWorkLimits": {
        "additionalProperties": false,
        "properties": {
          "pages": {
            "const": 10,
            "title": "Pages",
            "type": "integer"
          },
          "page_bytes": {
            "const": 262144,
            "title": "Page Bytes",
            "type": "integer"
          },
          "text_bytes": {
            "const": 1048576,
            "title": "Text Bytes",
            "type": "integer"
          },
          "lines": {
            "const": 4096,
            "title": "Lines",
            "type": "integer"
          },
          "line_characters": {
            "const": 4096,
            "title": "Line Characters",
            "type": "integer"
          },
          "facts": {
            "const": 128,
            "title": "Facts",
            "type": "integer"
          }
        },
        "required": [
          "pages",
          "page_bytes",
          "text_bytes",
          "lines",
          "line_characters",
          "facts"
        ],
        "title": "CandidateWorkLimits",
        "type": "object"
      }
    },
    "additionalProperties": false,
    "properties": {
      "schema_version": {
        "const": "aviation/wb-numeric-candidates@1",
        "title": "Schema Version",
        "type": "string"
      },
      "planning_only": {
        "const": true,
        "title": "Planning Only",
        "type": "boolean"
      },
      "candidate_only": {
        "const": true,
        "title": "Candidate Only",
        "type": "boolean"
      },
      "automatic_numeric_promotion": {
        "const": false,
        "title": "Automatic Numeric Promotion",
        "type": "boolean"
      },
      "source_admission": {
        "const": "not-evaluated",
        "title": "Source Admission",
        "type": "string"
      },
      "flight_eligibility": {
        "const": "ineligible",
        "title": "Flight Eligibility",
        "type": "string"
      },
      "request": {
        "$ref": "#/$defs/CandidatePreviewRequest"
      },
      "limits": {
        "$ref": "#/$defs/CandidateWorkLimits"
      },
      "type": {
        "anyOf": [
          {
            "$ref": "#/$defs/CandidateType"
          },
          {
            "type": "null"
          }
        ]
      },
      "document": {
        "$ref": "#/$defs/CandidateDocument"
      },
      "facts": {
        "items": {
          "$ref": "#/$defs/CandidateQuantity"
        },
        "maxItems": 128,
        "title": "Facts",
        "type": "array"
      },
      "pages": {
        "items": {
          "$ref": "#/$defs/CandidatePage"
        },
        "maxItems": 10,
        "title": "Pages",
        "type": "array"
      },
      "next_after_page": {
        "anyOf": [
          {
            "maximum": 1500,
            "minimum": 1,
            "type": "integer"
          },
          {
            "type": "null"
          }
        ],
        "title": "Next After Page"
      },
      "limitations": {
        "items": {
          "maxLength": 256,
          "minLength": 1,
          "type": "string"
        },
        "maxItems": 16,
        "title": "Limitations",
        "type": "array"
      },
      "fingerprint": {
        "anyOf": [
          {
            "pattern": "^[0-9a-f]{64}$",
            "type": "string"
          },
          {
            "type": "null"
          }
        ],
        "title": "Fingerprint"
      },
      "status": {
        "enum": [
          "indeterminate",
          "candidates",
          "no-candidates"
        ],
        "title": "Status",
        "type": "string"
      },
      "coverage_complete": {
        "const": false,
        "title": "Coverage Complete",
        "type": "boolean"
      },
      "numeric_records_created": {
        "const": 0,
        "title": "Numeric Records Created",
        "type": "integer"
      }
    },
    "required": [
      "schema_version",
      "planning_only",
      "candidate_only",
      "automatic_numeric_promotion",
      "source_admission",
      "flight_eligibility",
      "request",
      "limits",
      "type",
      "document",
      "facts",
      "pages",
      "next_after_page",
      "limitations",
      "fingerprint",
      "status",
      "coverage_complete",
      "numeric_records_created"
    ],
    "title": "CandidatePreview",
    "type": "object"
  },
  "calculation": {
    "$defs": {
      "CalculationAircraft": {
        "additionalProperties": false,
        "properties": {
          "type_id": {
            "anyOf": [
              {
                "pattern": "^wb_[0-9a-f]{32}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Type Id"
          },
          "icao": {
            "anyOf": [
              {
                "maxLength": 4,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Icao"
          },
          "configuration_id": {
            "anyOf": [
              {
                "pattern": "^wb_[0-9a-f]{32}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Configuration Id"
          },
          "configuration_revision": {
            "anyOf": [
              {
                "maximum": Number("9223372036854775807"),
                "minimum": 1,
                "type": "integer"
              },
              {
                "type": "null"
              }
            ],
            "title": "Configuration Revision"
          },
          "configuration_name": {
            "anyOf": [
              {
                "maxLength": 256,
                "minLength": 1,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Configuration Name"
          },
          "seat_count": {
            "anyOf": [
              {
                "maximum": 8,
                "minimum": 1,
                "type": "integer"
              },
              {
                "type": "null"
              }
            ],
            "title": "Seat Count"
          },
          "tail_id": {
            "anyOf": [
              {
                "pattern": "^wb_[0-9a-f]{32}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Tail Id"
          },
          "registration": {
            "anyOf": [
              {
                "maxLength": 12,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Registration"
          }
        },
        "required": [
          "type_id",
          "icao",
          "configuration_id",
          "configuration_revision",
          "configuration_name",
          "seat_count",
          "tail_id",
          "registration"
        ],
        "title": "CalculationAircraft",
        "type": "object"
      },
      "CalculationAllocation": {
        "additionalProperties": false,
        "properties": {
          "origin": {
            "enum": [
              "saved",
              "proposed-not-saved"
            ],
            "title": "Origin",
            "type": "string"
          },
          "fuel_origin": {
            "enum": [
              "saved",
              "no-fuel-configuration",
              "proposed-not-saved"
            ],
            "title": "Fuel Origin",
            "type": "string"
          },
          "mission_patch": {
            "$ref": "#/$defs/CalculationMissionPatch"
          }
        },
        "required": [
          "origin",
          "fuel_origin",
          "mission_patch"
        ],
        "title": "CalculationAllocation",
        "type": "object"
      },
      "CalculationBinding": {
        "additionalProperties": false,
        "properties": {
          "id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Id",
            "type": "string"
          },
          "kind": {
            "enum": [
              "mission",
              "type",
              "configuration",
              "tail",
              "empty_record"
            ],
            "title": "Kind",
            "type": "string"
          },
          "revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 1,
            "title": "Revision",
            "type": "integer"
          }
        },
        "required": [
          "id",
          "kind",
          "revision"
        ],
        "title": "CalculationBinding",
        "type": "object"
      },
      "CalculationCGLimits": {
        "additionalProperties": false,
        "properties": {
          "forward": {
            "title": "Forward",
            "type": "number"
          },
          "aft": {
            "title": "Aft",
            "type": "number"
          }
        },
        "required": [
          "forward",
          "aft"
        ],
        "title": "CalculationCGLimits",
        "type": "object"
      },
      "CalculationCohortSummary": {
        "additionalProperties": false,
        "properties": {
          "status": {
            "enum": [
              "insufficient-data",
              "references-available",
              "empirical-mean",
              "indeterminate"
            ],
            "title": "Status",
            "type": "string"
          },
          "fingerprint": {
            "anyOf": [
              {
                "pattern": "^[0-9a-f]{64}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Fingerprint"
          },
          "empirical_sample_count": {
            "maximum": 4096,
            "minimum": 0,
            "title": "Empirical Sample Count",
            "type": "integer"
          },
          "exclusion_count": {
            "maximum": 16384,
            "minimum": 0,
            "title": "Exclusion Count",
            "type": "integer"
          },
          "warnings": {
            "items": {
              "maxLength": 512,
              "minLength": 1,
              "type": "string"
            },
            "maxItems": 16,
            "title": "Warnings",
            "type": "array"
          }
        },
        "required": [
          "status",
          "fingerprint",
          "empirical_sample_count",
          "exclusion_count",
          "warnings"
        ],
        "title": "CalculationCohortSummary",
        "type": "object"
      },
      "CalculationCoverage": {
        "additionalProperties": false,
        "properties": {
          "scope": {
            "const": "one-saved-mission-and-selected-aircraft-context",
            "title": "Scope",
            "type": "string"
          },
          "complete": {
            "title": "Complete",
            "type": "boolean"
          },
          "entered_fuel_path": {
            "title": "Entered Fuel Path",
            "type": "boolean"
          },
          "evaluated_fuel_paths": {
            "maximum": 8,
            "minimum": 0,
            "title": "Evaluated Fuel Paths",
            "type": "integer"
          },
          "evaluated_assignments": {
            "maximum": 32,
            "minimum": 0,
            "title": "Evaluated Assignments",
            "type": "integer"
          },
          "examined_seat_nodes": {
            "maximum": 20000,
            "minimum": 0,
            "title": "Examined Seat Nodes",
            "type": "integer"
          },
          "payload_work": {
            "maximum": 200000,
            "minimum": 0,
            "title": "Payload Work",
            "type": "integer"
          },
          "fuel_proposals": {
            "anyOf": [
              {
                "$ref": "#/$defs/FuelProposalCoverage"
              },
              {
                "type": "null"
              }
            ]
          },
          "limits": {
            "$ref": "#/$defs/CalculationLimits"
          }
        },
        "required": [
          "scope",
          "complete",
          "entered_fuel_path",
          "evaluated_fuel_paths",
          "evaluated_assignments",
          "examined_seat_nodes",
          "payload_work",
          "fuel_proposals",
          "limits"
        ],
        "title": "CalculationCoverage",
        "type": "object"
      },
      "CalculationEnvelopeCheck": {
        "additionalProperties": false,
        "properties": {
          "progress": {
            "maximum": 1,
            "minimum": 0,
            "title": "Progress",
            "type": "number"
          },
          "weight": {
            "exclusiveMinimum": 0,
            "title": "Weight",
            "type": "number"
          },
          "moment": {
            "title": "Moment",
            "type": "number"
          },
          "cg": {
            "title": "Cg",
            "type": "number"
          },
          "limits": {
            "anyOf": [
              {
                "$ref": "#/$defs/CalculationCGLimits"
              },
              {
                "type": "null"
              }
            ]
          },
          "withinEnvelope": {
            "title": "Withinenvelope",
            "type": "boolean"
          }
        },
        "required": [
          "progress",
          "weight",
          "moment",
          "cg",
          "limits",
          "withinEnvelope"
        ],
        "title": "CalculationEnvelopeCheck",
        "type": "object"
      },
      "CalculationEnvelopeResult": {
        "additionalProperties": false,
        "properties": {
          "withinEnvelope": {
            "title": "Withinenvelope",
            "type": "boolean"
          },
          "checks": {
            "items": {
              "$ref": "#/$defs/CalculationEnvelopeCheck"
            },
            "maxItems": 4096,
            "minItems": 2,
            "title": "Checks",
            "type": "array"
          }
        },
        "required": [
          "withinEnvelope",
          "checks"
        ],
        "title": "CalculationEnvelopeResult",
        "type": "object"
      },
      "CalculationEnvelopeRow": {
        "additionalProperties": false,
        "properties": {
          "weight": {
            "exclusiveMinimum": 0,
            "title": "Weight",
            "type": "number"
          },
          "forward": {
            "title": "Forward",
            "type": "number"
          },
          "aft": {
            "title": "Aft",
            "type": "number"
          }
        },
        "required": [
          "weight",
          "forward",
          "aft"
        ],
        "title": "CalculationEnvelopeRow",
        "type": "object"
      },
      "CalculationFuelMargin": {
        "additionalProperties": false,
        "properties": {
          "id": {
            "maxLength": 48,
            "minLength": 1,
            "pattern": "^[a-zA-Z0-9][a-zA-Z0-9_.-]*$",
            "title": "Id",
            "type": "string"
          },
          "progress": {
            "maximum": 1,
            "minimum": 0,
            "title": "Progress",
            "type": "number"
          },
          "maximum": {
            "minimum": 0,
            "title": "Maximum",
            "type": "number"
          },
          "imbalance": {
            "minimum": 0,
            "title": "Imbalance",
            "type": "number"
          },
          "margin": {
            "title": "Margin",
            "type": "number"
          },
          "withinLimit": {
            "title": "Withinlimit",
            "type": "boolean"
          }
        },
        "required": [
          "id",
          "progress",
          "maximum",
          "imbalance",
          "margin",
          "withinLimit"
        ],
        "title": "CalculationFuelMargin",
        "type": "object"
      },
      "CalculationKnot": {
        "additionalProperties": false,
        "properties": {
          "progress": {
            "maximum": 1,
            "minimum": 0,
            "title": "Progress",
            "type": "number"
          },
          "weight": {
            "exclusiveMinimum": 0,
            "title": "Weight",
            "type": "number"
          },
          "moment": {
            "title": "Moment",
            "type": "number"
          }
        },
        "required": [
          "progress",
          "weight",
          "moment"
        ],
        "title": "CalculationKnot",
        "type": "object"
      },
      "CalculationLimits": {
        "additionalProperties": false,
        "properties": {
          "fuel_plans": {
            "const": 8,
            "title": "Fuel Plans",
            "type": "integer"
          },
          "fuel_nodes": {
            "const": 256,
            "title": "Fuel Nodes",
            "type": "integer"
          },
          "fuel_work": {
            "const": 200000,
            "title": "Fuel Work",
            "type": "integer"
          },
          "evaluations": {
            "const": 32,
            "title": "Evaluations",
            "type": "integer"
          },
          "seat_nodes": {
            "const": 20000,
            "title": "Seat Nodes",
            "type": "integer"
          },
          "payload_nodes": {
            "const": 256,
            "title": "Payload Nodes",
            "type": "integer"
          },
          "payload_work": {
            "const": 200000,
            "title": "Payload Work",
            "type": "integer"
          }
        },
        "required": [
          "fuel_plans",
          "fuel_nodes",
          "fuel_work",
          "evaluations",
          "seat_nodes",
          "payload_nodes",
          "payload_work"
        ],
        "title": "CalculationLimits",
        "type": "object"
      },
      "CalculationMissionPatch": {
        "additionalProperties": false,
        "properties": {
          "occupant_seat_ids": {
            "items": {
              "maxLength": 48,
              "minLength": 1,
              "pattern": "^[a-zA-Z0-9][a-zA-Z0-9_.-]*$",
              "type": "string"
            },
            "maxItems": 8,
            "minItems": 1,
            "title": "Occupant Seat Ids",
            "type": "array"
          },
          "baggage_station_weights_lb": {
            "additionalProperties": false,
            "maxProperties": 32,
            "patternProperties": {
              "^[a-zA-Z0-9][a-zA-Z0-9_.-]*$": {
                "maximum": 1000000.0,
                "minimum": 0,
                "type": "number"
              }
            },
            "propertyNames": {
              "maxLength": 48,
              "minLength": 1
            },
            "title": "Baggage Station Weights Lb",
            "type": "object"
          },
          "fuel_states": {
            "items": {
              "$ref": "#/$defs/MissionFuelState"
            },
            "maxItems": 128,
            "title": "Fuel States",
            "type": "array"
          },
          "takeoff_progress": {
            "anyOf": [
              {
                "maximum": 1,
                "minimum": 0,
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Takeoff Progress"
          },
          "planned_burn_gallons": {
            "anyOf": [
              {
                "const": 0,
                "type": "integer"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Planned Burn Gallons"
          },
          "type_id": {
            "anyOf": [
              {
                "pattern": "^wb_[0-9a-f]{32}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Type Id"
          },
          "configuration_id": {
            "anyOf": [
              {
                "pattern": "^wb_[0-9a-f]{32}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Configuration Id"
          },
          "tail_id": {
            "anyOf": [
              {
                "pattern": "^wb_[0-9a-f]{32}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Tail Id"
          }
        },
        "required": [
          "occupant_seat_ids",
          "baggage_station_weights_lb",
          "fuel_states",
          "takeoff_progress"
        ],
        "title": "CalculationMissionPatch",
        "type": "object"
      },
      "CalculationPhaseMargin": {
        "additionalProperties": false,
        "properties": {
          "weight": {
            "minimum": 0,
            "title": "Weight",
            "type": "number"
          },
          "maximum": {
            "anyOf": [
              {
                "minimum": 0,
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Maximum"
          },
          "margin": {
            "anyOf": [
              {
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Margin"
          },
          "notApplicable": {
            "anyOf": [
              {
                "maxLength": 512,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Notapplicable"
          },
          "withinLimit": {
            "title": "Withinlimit",
            "type": "boolean"
          },
          "phase": {
            "enum": [
              "ramp",
              "takeoff",
              "landing",
              "zeroFuel"
            ],
            "title": "Phase",
            "type": "string"
          },
          "moment": {
            "title": "Moment",
            "type": "number"
          },
          "cg": {
            "title": "Cg",
            "type": "number"
          }
        },
        "required": [
          "weight",
          "maximum",
          "margin",
          "notApplicable",
          "withinLimit",
          "phase",
          "moment",
          "cg"
        ],
        "title": "CalculationPhaseMargin",
        "type": "object"
      },
      "CalculationPoint": {
        "additionalProperties": false,
        "properties": {
          "weight": {
            "exclusiveMinimum": 0,
            "title": "Weight",
            "type": "number"
          },
          "moment": {
            "title": "Moment",
            "type": "number"
          },
          "cg": {
            "title": "Cg",
            "type": "number"
          }
        },
        "required": [
          "weight",
          "moment",
          "cg"
        ],
        "title": "CalculationPoint",
        "type": "object"
      },
      "CalculationSourceTarget": {
        "additionalProperties": false,
        "properties": {
          "type_id": {
            "anyOf": [
              {
                "pattern": "^wb_[0-9a-f]{32}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Type Id"
          },
          "configuration_id": {
            "anyOf": [
              {
                "pattern": "^wb_[0-9a-f]{32}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Configuration Id"
          },
          "tail_id": {
            "anyOf": [
              {
                "pattern": "^wb_[0-9a-f]{32}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Tail Id"
          }
        },
        "required": [
          "type_id",
          "configuration_id",
          "tail_id"
        ],
        "title": "CalculationSourceTarget",
        "type": "object"
      },
      "CalculationStationMargin": {
        "additionalProperties": false,
        "properties": {
          "weight": {
            "minimum": 0,
            "title": "Weight",
            "type": "number"
          },
          "maximum": {
            "anyOf": [
              {
                "minimum": 0,
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Maximum"
          },
          "margin": {
            "anyOf": [
              {
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Margin"
          },
          "notApplicable": {
            "anyOf": [
              {
                "maxLength": 512,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Notapplicable"
          },
          "withinLimit": {
            "title": "Withinlimit",
            "type": "boolean"
          },
          "id": {
            "maxLength": 48,
            "minLength": 1,
            "pattern": "^[a-zA-Z0-9][a-zA-Z0-9_.-]*$",
            "title": "Id",
            "type": "string"
          }
        },
        "required": [
          "weight",
          "maximum",
          "margin",
          "notApplicable",
          "withinLimit",
          "id"
        ],
        "title": "CalculationStationMargin",
        "type": "object"
      },
      "CalculationUnits": {
        "additionalProperties": false,
        "properties": {
          "mass": {
            "const": "lb",
            "title": "Mass",
            "type": "string"
          },
          "arm": {
            "const": "in",
            "title": "Arm",
            "type": "string"
          },
          "moment": {
            "const": "lb-in",
            "title": "Moment",
            "type": "string"
          },
          "fuel": {
            "const": "US-gal",
            "title": "Fuel",
            "type": "string"
          },
          "fuel_rate": {
            "const": "US-gal/h",
            "title": "Fuel Rate",
            "type": "string"
          }
        },
        "required": [
          "mass",
          "arm",
          "moment",
          "fuel",
          "fuel_rate"
        ],
        "title": "CalculationUnits",
        "type": "object"
      },
      "CohortAlias": {
        "additionalProperties": false,
        "properties": {
          "id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Id",
            "type": "string"
          },
          "revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 1,
            "title": "Revision",
            "type": "integer"
          }
        },
        "required": [
          "id",
          "revision"
        ],
        "title": "CohortAlias",
        "type": "object"
      },
      "CohortCondition": {
        "additionalProperties": false,
        "description": "Canonical empty condition: weight in lb, moment in lb-in, cg in signed inches.",
        "properties": {
          "weight": {
            "exclusiveMinimum": 0,
            "maximum": 1000000.0,
            "title": "Weight",
            "type": "number"
          },
          "moment": {
            "maximum": 1000000000000.0,
            "minimum": -1000000000000.0,
            "title": "Moment",
            "type": "number"
          },
          "cg": {
            "title": "Cg",
            "type": "number"
          }
        },
        "required": [
          "weight",
          "moment",
          "cg"
        ],
        "title": "CohortCondition",
        "type": "object"
      },
      "CohortContributor": {
        "additionalProperties": false,
        "properties": {
          "id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Id",
            "type": "string"
          },
          "revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 1,
            "title": "Revision",
            "type": "integer"
          },
          "observed_on": {
            "format": "date",
            "pattern": "^\\d{4}-\\d{2}-\\d{2}$",
            "title": "Observed On",
            "type": "string"
          },
          "source_id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Source Id",
            "type": "string"
          }
        },
        "required": [
          "id",
          "revision",
          "observed_on",
          "source_id"
        ],
        "title": "CohortContributor",
        "type": "object"
      },
      "CohortDates": {
        "additionalProperties": false,
        "properties": {
          "first": {
            "anyOf": [
              {
                "format": "date",
                "pattern": "^\\d{4}-\\d{2}-\\d{2}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "First"
          },
          "last": {
            "anyOf": [
              {
                "format": "date",
                "pattern": "^\\d{4}-\\d{2}-\\d{2}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Last"
          }
        },
        "required": [
          "first",
          "last"
        ],
        "title": "CohortDates",
        "type": "object"
      },
      "CohortReference": {
        "additionalProperties": false,
        "properties": {
          "id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Id",
            "type": "string"
          },
          "revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 1,
            "title": "Revision",
            "type": "integer"
          },
          "basis": {
            "enum": [
              "manual-assumption",
              "published-typical",
              "handbook-example"
            ],
            "title": "Basis",
            "type": "string"
          },
          "condition": {
            "anyOf": [
              {
                "$ref": "#/$defs/CohortCondition"
              },
              {
                "type": "null"
              }
            ]
          },
          "fuel_burn_gph": {
            "anyOf": [
              {
                "exclusiveMinimum": 0,
                "maximum": 100000,
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Fuel Burn Gph"
          },
          "fuel_phase": {
            "enum": [
              "cruise",
              "climb",
              "taxi",
              "mixed",
              "unspecified"
            ],
            "title": "Fuel Phase",
            "type": "string"
          },
          "fuel_conditions": {
            "anyOf": [
              {
                "maxLength": 256,
                "minLength": 1,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Fuel Conditions"
          },
          "source_ids": {
            "items": {
              "pattern": "^wb_[0-9a-f]{32}$",
              "type": "string"
            },
            "maxItems": 4096,
            "title": "Source Ids",
            "type": "array"
          },
          "aliases": {
            "items": {
              "$ref": "#/$defs/CohortAlias"
            },
            "maxItems": 4096,
            "title": "Aliases",
            "type": "array"
          }
        },
        "required": [
          "id",
          "revision",
          "basis",
          "condition",
          "fuel_burn_gph",
          "fuel_phase",
          "fuel_conditions",
          "source_ids",
          "aliases"
        ],
        "title": "CohortReference",
        "type": "object"
      },
      "CohortStatistics": {
        "additionalProperties": false,
        "properties": {
          "count": {
            "maximum": 4096,
            "minimum": 0,
            "title": "Count",
            "type": "integer"
          },
          "mean": {
            "anyOf": [
              {
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Mean"
          },
          "minimum": {
            "anyOf": [
              {
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Minimum"
          },
          "maximum": {
            "anyOf": [
              {
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Maximum"
          },
          "sample_stddev": {
            "anyOf": [
              {
                "minimum": 0,
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Sample Stddev"
          }
        },
        "required": [
          "count",
          "mean",
          "minimum",
          "maximum",
          "sample_stddev"
        ],
        "title": "CohortStatistics",
        "type": "object"
      },
      "FuelManagementAssumption": {
        "additionalProperties": false,
        "properties": {
          "kind": {
            "const": "proposed-fuel-management",
            "title": "Kind",
            "type": "string"
          },
          "approved_procedure": {
            "const": false,
            "title": "Approved Procedure",
            "type": "boolean"
          },
          "abstract_progress_not_elapsed_time": {
            "const": true,
            "title": "Abstract Progress Not Elapsed Time",
            "type": "boolean"
          }
        },
        "required": [
          "kind",
          "approved_procedure",
          "abstract_progress_not_elapsed_time"
        ],
        "title": "FuelManagementAssumption",
        "type": "object"
      },
      "FuelNumbers": {
        "additionalProperties": false,
        "properties": {
          "rampGallons": {
            "minimum": 0,
            "title": "Rampgallons",
            "type": "number"
          },
          "takeoffGallons": {
            "minimum": 0,
            "title": "Takeoffgallons",
            "type": "number"
          },
          "landingGallons": {
            "anyOf": [
              {
                "minimum": 0,
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Landinggallons"
          },
          "totalBurnGallons": {
            "anyOf": [
              {
                "minimum": 0,
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Totalburngallons"
          },
          "taxiGallons": {
            "minimum": 0,
            "title": "Taxigallons",
            "type": "number"
          },
          "climbGallons": {
            "anyOf": [
              {
                "minimum": 0,
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Climbgallons"
          },
          "cruiseGallons": {
            "anyOf": [
              {
                "minimum": 0,
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Cruisegallons"
          },
          "reserveGallons": {
            "anyOf": [
              {
                "minimum": 0,
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Reservegallons"
          }
        },
        "required": [
          "rampGallons",
          "takeoffGallons",
          "landingGallons",
          "totalBurnGallons",
          "taxiGallons",
          "climbGallons",
          "cruiseGallons",
          "reserveGallons"
        ],
        "title": "FuelNumbers",
        "type": "object"
      },
      "FuelProposalCoverage": {
        "additionalProperties": false,
        "properties": {
          "complete": {
            "const": false,
            "title": "Complete",
            "type": "boolean"
          },
          "proposals": {
            "maximum": 8,
            "minimum": 0,
            "title": "Proposals",
            "type": "integer"
          },
          "examined_nodes": {
            "maximum": 256,
            "minimum": 0,
            "title": "Examined Nodes",
            "type": "integer"
          },
          "work": {
            "maximum": 200000,
            "minimum": 0,
            "title": "Work",
            "type": "integer"
          },
          "reason": {
            "maxLength": 64,
            "title": "Reason",
            "type": "string"
          }
        },
        "required": [
          "complete",
          "proposals",
          "examined_nodes",
          "work",
          "reason"
        ],
        "title": "FuelProposalCoverage",
        "type": "object"
      },
      "FuelRateBinding": {
        "additionalProperties": false,
        "properties": {
          "id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Id",
            "type": "string"
          },
          "revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 1,
            "title": "Revision",
            "type": "integer"
          },
          "kind": {
            "enum": [
              "mission",
              "tail",
              "configuration",
              "type"
            ],
            "title": "Kind",
            "type": "string"
          },
          "origin": {
            "enum": [
              "mission-override",
              "selected-catalog",
              "reserve-explicit",
              "same-as-cruise"
            ],
            "title": "Origin",
            "type": "string"
          },
          "label": {
            "maxLength": 256,
            "minLength": 1,
            "title": "Label",
            "type": "string"
          },
          "gph": {
            "anyOf": [
              {
                "exclusiveMinimum": 0,
                "maximum": 100000,
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Gph"
          },
          "phase": {
            "enum": [
              "cruise",
              "climb",
              "taxi",
              "mixed",
              "unspecified",
              "reserve-planning"
            ],
            "title": "Phase",
            "type": "string"
          },
          "conditions": {
            "anyOf": [
              {
                "maxLength": 256,
                "minLength": 1,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Conditions"
          },
          "source_ids": {
            "items": {
              "pattern": "^wb_[0-9a-f]{32}$",
              "type": "string"
            },
            "maxItems": 64,
            "title": "Source Ids",
            "type": "array"
          },
          "state": {
            "enum": [
              "draft",
              "candidate",
              "entered",
              "reviewed",
              "rejected",
              "archived"
            ],
            "title": "State",
            "type": "string"
          }
        },
        "required": [
          "id",
          "revision",
          "kind",
          "origin",
          "label",
          "gph",
          "phase",
          "conditions",
          "source_ids",
          "state"
        ],
        "title": "FuelRateBinding",
        "type": "object"
      },
      "FuelRecordBinding": {
        "additionalProperties": false,
        "properties": {
          "id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Id",
            "type": "string"
          },
          "revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 1,
            "title": "Revision",
            "type": "integer"
          },
          "kind": {
            "enum": [
              "mission",
              "tail",
              "configuration",
              "type"
            ],
            "title": "Kind",
            "type": "string"
          }
        },
        "required": [
          "id",
          "revision",
          "kind"
        ],
        "title": "FuelRecordBinding",
        "type": "object"
      },
      "LoadingCalculation": {
        "additionalProperties": false,
        "properties": {
          "withinLimits": {
            "title": "Withinlimits",
            "type": "boolean"
          },
          "zeroFuel": {
            "$ref": "#/$defs/CalculationPoint"
          },
          "knots": {
            "items": {
              "$ref": "#/$defs/CalculationKnot"
            },
            "maxItems": 256,
            "minItems": 2,
            "title": "Knots",
            "type": "array"
          },
          "envelope": {
            "$ref": "#/$defs/CalculationEnvelopeResult"
          },
          "phaseConditions": {
            "items": {
              "$ref": "#/$defs/CalculationPhaseMargin"
            },
            "maxItems": 4,
            "minItems": 4,
            "title": "Phaseconditions",
            "type": "array"
          },
          "stationMargins": {
            "items": {
              "$ref": "#/$defs/CalculationStationMargin"
            },
            "maxItems": 32,
            "title": "Stationmargins",
            "type": "array"
          },
          "groupMargins": {
            "items": {
              "$ref": "#/$defs/CalculationStationMargin"
            },
            "maxItems": 32,
            "title": "Groupmargins",
            "type": "array"
          },
          "fuelRuleMargins": {
            "items": {
              "$ref": "#/$defs/CalculationFuelMargin"
            },
            "maxItems": 8192,
            "title": "Fuelrulemargins",
            "type": "array"
          }
        },
        "required": [
          "withinLimits",
          "zeroFuel",
          "knots",
          "envelope",
          "phaseConditions",
          "stationMargins",
          "groupMargins",
          "fuelRuleMargins"
        ],
        "title": "LoadingCalculation",
        "type": "object"
      },
      "MeanEstimateBasis": {
        "additionalProperties": false,
        "properties": {
          "kind": {
            "const": "compatible-cohort-mean",
            "title": "Kind",
            "type": "string"
          },
          "planning_only": {
            "const": true,
            "title": "Planning Only",
            "type": "boolean"
          },
          "configuration_id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Configuration Id",
            "type": "string"
          },
          "configuration_revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 1,
            "title": "Configuration Revision",
            "type": "integer"
          },
          "catalog_revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 0,
            "title": "Catalog Revision",
            "type": "integer"
          },
          "fingerprint": {
            "anyOf": [
              {
                "pattern": "^[0-9a-f]{64}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Fingerprint"
          },
          "empirical_sample_count": {
            "maximum": 4096,
            "minimum": 0,
            "title": "Empirical Sample Count",
            "type": "integer"
          },
          "condition": {
            "anyOf": [
              {
                "$ref": "#/$defs/CohortCondition"
              },
              {
                "type": "null"
              }
            ]
          },
          "empty_weight_lb": {
            "$ref": "#/$defs/CohortStatistics"
          },
          "empty_moment_lb_in": {
            "$ref": "#/$defs/CohortStatistics"
          },
          "paired_sample_covariance": {
            "anyOf": [
              {
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Paired Sample Covariance"
          },
          "contributors": {
            "items": {
              "$ref": "#/$defs/CohortContributor"
            },
            "maxItems": 4096,
            "title": "Contributors",
            "type": "array"
          },
          "observation_dates": {
            "$ref": "#/$defs/CohortDates"
          },
          "population_confidence_established": {
            "const": false,
            "title": "Population Confidence Established",
            "type": "boolean"
          }
        },
        "required": [
          "kind",
          "planning_only",
          "configuration_id",
          "configuration_revision",
          "catalog_revision",
          "fingerprint",
          "empirical_sample_count",
          "condition",
          "empty_weight_lb",
          "empty_moment_lb_in",
          "paired_sample_covariance",
          "contributors",
          "observation_dates",
          "population_confidence_established"
        ],
        "title": "MeanEstimateBasis",
        "type": "object"
      },
      "MissionFuelPreview": {
        "additionalProperties": false,
        "properties": {
          "schema_version": {
            "const": "aviation/wb-mission-fuel@1",
            "title": "Schema Version",
            "type": "string"
          },
          "planning_only": {
            "const": true,
            "title": "Planning Only",
            "type": "boolean"
          },
          "status": {
            "enum": [
              "calculated",
              "partial",
              "insufficient-data"
            ],
            "title": "Status",
            "type": "string"
          },
          "catalog_revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 0,
            "title": "Catalog Revision",
            "type": "integer"
          },
          "mission": {
            "$ref": "#/$defs/FuelRecordBinding"
          },
          "context": {
            "items": {
              "$ref": "#/$defs/FuelRecordBinding"
            },
            "maxItems": 3,
            "title": "Context",
            "type": "array"
          },
          "selected_rate": {
            "anyOf": [
              {
                "$ref": "#/$defs/FuelRateBinding"
              },
              {
                "type": "null"
              }
            ]
          },
          "reserve_rate": {
            "anyOf": [
              {
                "$ref": "#/$defs/FuelRateBinding"
              },
              {
                "type": "null"
              }
            ]
          },
          "fuel": {
            "anyOf": [
              {
                "$ref": "#/$defs/FuelNumbers"
              },
              {
                "type": "null"
              }
            ]
          },
          "missing": {
            "items": {
              "maxLength": 256,
              "minLength": 1,
              "type": "string"
            },
            "maxItems": 16,
            "title": "Missing",
            "type": "array"
          },
          "warnings": {
            "items": {
              "maxLength": 256,
              "minLength": 1,
              "type": "string"
            },
            "maxItems": 16,
            "title": "Warnings",
            "type": "array"
          },
          "unused_fields": {
            "items": {
              "maxLength": 256,
              "minLength": 1,
              "type": "string"
            },
            "maxItems": 16,
            "title": "Unused Fields",
            "type": "array"
          }
        },
        "required": [
          "schema_version",
          "planning_only",
          "status",
          "catalog_revision",
          "mission",
          "context",
          "selected_rate",
          "reserve_rate",
          "fuel",
          "missing",
          "warnings",
          "unused_fields"
        ],
        "title": "MissionFuelPreview",
        "type": "object"
      },
      "MissionFuelState": {
        "additionalProperties": false,
        "properties": {
          "progress": {
            "maximum": 1,
            "minimum": 0,
            "title": "Progress",
            "type": "number"
          },
          "tank_gallons": {
            "additionalProperties": false,
            "maxProperties": 8,
            "minProperties": 1,
            "patternProperties": {
              "^[a-zA-Z0-9][a-zA-Z0-9_.-]*$": {
                "maximum": 100000,
                "minimum": 0,
                "type": "number"
              }
            },
            "propertyNames": {
              "maxLength": 48,
              "minLength": 1
            },
            "title": "Tank Gallons",
            "type": "object"
          }
        },
        "required": [
          "progress",
          "tank_gallons"
        ],
        "title": "MissionFuelState",
        "type": "object"
      },
      "NoFuelAssumption": {
        "additionalProperties": false,
        "properties": {
          "kind": {
            "const": "no-fuel-configuration",
            "title": "Kind",
            "type": "string"
          },
          "zero_landing_from_zero_carried": {
            "const": true,
            "title": "Zero Landing From Zero Carried",
            "type": "boolean"
          }
        },
        "required": [
          "kind",
          "zero_landing_from_zero_carried"
        ],
        "title": "NoFuelAssumption",
        "type": "object"
      },
      "OccupantAverageAssumption": {
        "additionalProperties": false,
        "properties": {
          "kind": {
            "const": "occupant-average",
            "title": "Kind",
            "type": "string"
          },
          "weight_lb": {
            "maximum": 1000000.0,
            "minimum": 0,
            "title": "Weight Lb",
            "type": "number"
          },
          "occupants": {
            "maximum": 8,
            "minimum": 1,
            "title": "Occupants",
            "type": "integer"
          },
          "includes_pilot_and_crew": {
            "const": true,
            "title": "Includes Pilot And Crew",
            "type": "boolean"
          }
        },
        "required": [
          "kind",
          "weight_lb",
          "occupants",
          "includes_pilot_and_crew"
        ],
        "title": "OccupantAverageAssumption",
        "type": "object"
      },
      "ProposedTargetAssumption": {
        "additionalProperties": false,
        "properties": {
          "kind": {
            "const": "proposed-aircraft-context",
            "title": "Kind",
            "type": "string"
          },
          "saved_placements_ignored": {
            "const": true,
            "title": "Saved Placements Ignored",
            "type": "boolean"
          }
        },
        "required": [
          "kind",
          "saved_placements_ignored"
        ],
        "title": "ProposedTargetAssumption",
        "type": "object"
      },
      "ReferenceEstimateBasis": {
        "additionalProperties": false,
        "properties": {
          "kind": {
            "enum": [
              "manual-assumption",
              "published-typical",
              "handbook-example"
            ],
            "title": "Kind",
            "type": "string"
          },
          "planning_only": {
            "const": true,
            "title": "Planning Only",
            "type": "boolean"
          },
          "configuration_id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Configuration Id",
            "type": "string"
          },
          "configuration_revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 1,
            "title": "Configuration Revision",
            "type": "integer"
          },
          "catalog_revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 0,
            "title": "Catalog Revision",
            "type": "integer"
          },
          "fingerprint": {
            "anyOf": [
              {
                "pattern": "^[0-9a-f]{64}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Fingerprint"
          },
          "empirical_sample_count": {
            "const": 0,
            "title": "Empirical Sample Count",
            "type": "integer"
          },
          "condition": {
            "anyOf": [
              {
                "$ref": "#/$defs/CohortCondition"
              },
              {
                "type": "null"
              }
            ]
          },
          "reference": {
            "$ref": "#/$defs/CohortReference"
          }
        },
        "required": [
          "kind",
          "planning_only",
          "configuration_id",
          "configuration_revision",
          "catalog_revision",
          "fingerprint",
          "empirical_sample_count",
          "condition",
          "reference"
        ],
        "title": "ReferenceEstimateBasis",
        "type": "object"
      },
      "StaticCarriedAssumption": {
        "additionalProperties": false,
        "properties": {
          "kind": {
            "const": "static-carried-load",
            "title": "Kind",
            "type": "string"
          },
          "trip_burn_modelled": {
            "const": false,
            "title": "Trip Burn Modelled",
            "type": "boolean"
          },
          "taxi_burn_modelled": {
            "const": false,
            "title": "Taxi Burn Modelled",
            "type": "boolean"
          },
          "zero_burn_for_static_calculation": {
            "const": true,
            "title": "Zero Burn For Static Calculation",
            "type": "boolean"
          },
          "flight_range_or_endurance_calculated": {
            "const": false,
            "title": "Flight Range Or Endurance Calculated",
            "type": "boolean"
          }
        },
        "required": [
          "kind",
          "trip_burn_modelled",
          "taxi_burn_modelled",
          "zero_burn_for_static_calculation",
          "flight_range_or_endurance_calculated"
        ],
        "title": "StaticCarriedAssumption",
        "type": "object"
      },
      "TailSourceBinding": {
        "additionalProperties": false,
        "properties": {
          "record_id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Record Id",
            "type": "string"
          },
          "source_id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Source Id",
            "type": "string"
          },
          "source_revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 1,
            "title": "Source Revision",
            "type": "integer"
          },
          "fingerprint": {
            "pattern": "^[0-9a-f]{64}$",
            "title": "Fingerprint",
            "type": "string"
          }
        },
        "required": [
          "record_id",
          "source_id",
          "source_revision",
          "fingerprint"
        ],
        "title": "TailSourceBinding",
        "type": "object"
      },
      "TailSourceQualification": {
        "additionalProperties": false,
        "properties": {
          "status": {
            "enum": [
              "admitted",
              "refused",
              "indeterminate"
            ],
            "title": "Status",
            "type": "string"
          },
          "missing": {
            "items": {
              "maxLength": 512,
              "minLength": 1,
              "type": "string"
            },
            "maxItems": 512,
            "title": "Missing",
            "type": "array"
          },
          "records": {
            "items": {
              "$ref": "#/$defs/TailSourceRecord"
            },
            "maxItems": 4,
            "title": "Records",
            "type": "array"
          },
          "sources": {
            "items": {
              "$ref": "#/$defs/TailSourceBinding"
            },
            "maxItems": 256,
            "title": "Sources",
            "type": "array"
          },
          "fingerprint": {
            "anyOf": [
              {
                "pattern": "^[0-9a-f]{64}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Fingerprint"
          },
          "flight_approval": {
            "const": false,
            "title": "Flight Approval",
            "type": "boolean"
          },
          "independent_value_verification": {
            "const": false,
            "title": "Independent Value Verification",
            "type": "boolean"
          }
        },
        "required": [
          "status",
          "missing",
          "records",
          "sources",
          "fingerprint",
          "flight_approval",
          "independent_value_verification"
        ],
        "title": "TailSourceQualification",
        "type": "object"
      },
      "TailSourceRecord": {
        "additionalProperties": false,
        "properties": {
          "id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Id",
            "type": "string"
          },
          "kind": {
            "enum": [
              "type",
              "configuration",
              "tail",
              "empty_record"
            ],
            "title": "Kind",
            "type": "string"
          },
          "revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 1,
            "title": "Revision",
            "type": "integer"
          },
          "receipt": {
            "pattern": "^[0-9a-f]{64}$",
            "title": "Receipt",
            "type": "string"
          }
        },
        "required": [
          "id",
          "kind",
          "revision",
          "receipt"
        ],
        "title": "TailSourceRecord",
        "type": "object"
      }
    },
    "additionalProperties": false,
    "properties": {
      "schema_version": {
        "const": "aviation/wb-calculation@1",
        "title": "Schema Version",
        "type": "string"
      },
      "mission": {
        "$ref": "#/$defs/CalculationBinding"
      },
      "aircraft": {
        "$ref": "#/$defs/CalculationAircraft"
      },
      "bindings": {
        "items": {
          "$ref": "#/$defs/CalculationBinding"
        },
        "maxItems": 5,
        "title": "Bindings",
        "type": "array"
      },
      "catalog_revision": {
        "maximum": Number("9223372036854775807"),
        "minimum": 0,
        "title": "Catalog Revision",
        "type": "integer"
      },
      "context_origin": {
        "enum": [
          "saved-mission",
          "proposed-target"
        ],
        "title": "Context Origin",
        "type": "string"
      },
      "source_target": {
        "anyOf": [
          {
            "$ref": "#/$defs/CalculationSourceTarget"
          },
          {
            "type": "null"
          }
        ]
      },
      "calculation_mode": {
        "enum": [
          "planning",
          "flight"
        ],
        "title": "Calculation Mode",
        "type": "string"
      },
      "fuel_path_mode": {
        "enum": [
          "mission",
          "static-carried"
        ],
        "title": "Fuel Path Mode",
        "type": "string"
      },
      "total_occupants": {
        "maximum": 8,
        "minimum": 1,
        "title": "Total Occupants",
        "type": "integer"
      },
      "occupants_include_crew": {
        "const": true,
        "title": "Occupants Include Crew",
        "type": "boolean"
      },
      "units": {
        "$ref": "#/$defs/CalculationUnits"
      },
      "status": {
        "enum": [
          "within-supplied-limits",
          "constraint-violation",
          "allocation-violation",
          "insufficient-data",
          "indeterminate"
        ],
        "title": "Status",
        "type": "string"
      },
      "data_basis": {
        "enum": [
          "tail-record",
          "compatible-cohort-mean",
          "manual-assumption",
          "published-typical",
          "handbook-example",
          "unresolved-estimate"
        ],
        "title": "Data Basis",
        "type": "string"
      },
      "source_admission": {
        "enum": [
          "not-evaluated",
          "admitted",
          "refused",
          "indeterminate"
        ],
        "title": "Source Admission",
        "type": "string"
      },
      "flight_eligibility": {
        "enum": [
          "not-evaluated",
          "ineligible-estimated-condition",
          "eligible-tail-data",
          "ineligible-source-data",
          "ineligible-loading"
        ],
        "title": "Flight Eligibility",
        "type": "string"
      },
      "tail_source_qualification": {
        "anyOf": [
          {
            "$ref": "#/$defs/TailSourceQualification"
          },
          {
            "type": "null"
          }
        ],
        "default": null
      },
      "estimate_basis": {
        "anyOf": [
          {
            "discriminator": {
              "mapping": {
                "compatible-cohort-mean": "#/$defs/MeanEstimateBasis",
                "handbook-example": "#/$defs/ReferenceEstimateBasis",
                "manual-assumption": "#/$defs/ReferenceEstimateBasis",
                "published-typical": "#/$defs/ReferenceEstimateBasis"
              },
              "propertyName": "kind"
            },
            "oneOf": [
              {
                "$ref": "#/$defs/MeanEstimateBasis"
              },
              {
                "$ref": "#/$defs/ReferenceEstimateBasis"
              }
            ]
          },
          {
            "type": "null"
          }
        ],
        "title": "Estimate Basis"
      },
      "cohort_summary": {
        "anyOf": [
          {
            "$ref": "#/$defs/CalculationCohortSummary"
          },
          {
            "type": "null"
          }
        ]
      },
      "coverage": {
        "$ref": "#/$defs/CalculationCoverage"
      },
      "assumptions": {
        "items": {
          "discriminator": {
            "mapping": {
              "no-fuel-configuration": "#/$defs/NoFuelAssumption",
              "occupant-average": "#/$defs/OccupantAverageAssumption",
              "proposed-aircraft-context": "#/$defs/ProposedTargetAssumption",
              "proposed-fuel-management": "#/$defs/FuelManagementAssumption",
              "static-carried-load": "#/$defs/StaticCarriedAssumption"
            },
            "propertyName": "kind"
          },
          "oneOf": [
            {
              "$ref": "#/$defs/OccupantAverageAssumption"
            },
            {
              "$ref": "#/$defs/NoFuelAssumption"
            },
            {
              "$ref": "#/$defs/StaticCarriedAssumption"
            },
            {
              "$ref": "#/$defs/FuelManagementAssumption"
            },
            {
              "$ref": "#/$defs/ProposedTargetAssumption"
            }
          ]
        },
        "maxItems": 16,
        "title": "Assumptions",
        "type": "array"
      },
      "fuel": {
        "anyOf": [
          {
            "$ref": "#/$defs/MissionFuelPreview"
          },
          {
            "type": "null"
          }
        ]
      },
      "envelope": {
        "items": {
          "$ref": "#/$defs/CalculationEnvelopeRow"
        },
        "maxItems": 256,
        "title": "Envelope",
        "type": "array"
      },
      "result_role": {
        "anyOf": [
          {
            "enum": [
              "witness",
              "example-failure"
            ],
            "type": "string"
          },
          {
            "type": "null"
          }
        ],
        "title": "Result Role"
      },
      "result": {
        "anyOf": [
          {
            "$ref": "#/$defs/LoadingCalculation"
          },
          {
            "type": "null"
          }
        ]
      },
      "allocation": {
        "anyOf": [
          {
            "$ref": "#/$defs/CalculationAllocation"
          },
          {
            "type": "null"
          }
        ]
      },
      "missing": {
        "items": {
          "maxLength": 512,
          "minLength": 1,
          "type": "string"
        },
        "maxItems": 512,
        "title": "Missing",
        "type": "array"
      },
      "violations": {
        "items": {
          "maxLength": 512,
          "minLength": 1,
          "type": "string"
        },
        "maxItems": 512,
        "title": "Violations",
        "type": "array"
      }
    },
    "required": [
      "schema_version",
      "mission",
      "aircraft",
      "bindings",
      "catalog_revision",
      "context_origin",
      "source_target",
      "calculation_mode",
      "fuel_path_mode",
      "total_occupants",
      "occupants_include_crew",
      "units",
      "status",
      "data_basis",
      "source_admission",
      "flight_eligibility",
      "estimate_basis",
      "cohort_summary",
      "coverage",
      "assumptions",
      "fuel",
      "envelope",
      "result_role",
      "result",
      "allocation",
      "missing",
      "violations"
    ],
    "title": "CalculationReport",
    "type": "object"
  },
  "search": {
    "$defs": {
      "CalculationAircraft": {
        "additionalProperties": false,
        "properties": {
          "type_id": {
            "anyOf": [
              {
                "pattern": "^wb_[0-9a-f]{32}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Type Id"
          },
          "icao": {
            "anyOf": [
              {
                "maxLength": 4,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Icao"
          },
          "configuration_id": {
            "anyOf": [
              {
                "pattern": "^wb_[0-9a-f]{32}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Configuration Id"
          },
          "configuration_revision": {
            "anyOf": [
              {
                "maximum": Number("9223372036854775807"),
                "minimum": 1,
                "type": "integer"
              },
              {
                "type": "null"
              }
            ],
            "title": "Configuration Revision"
          },
          "configuration_name": {
            "anyOf": [
              {
                "maxLength": 256,
                "minLength": 1,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Configuration Name"
          },
          "seat_count": {
            "anyOf": [
              {
                "maximum": 8,
                "minimum": 1,
                "type": "integer"
              },
              {
                "type": "null"
              }
            ],
            "title": "Seat Count"
          },
          "tail_id": {
            "anyOf": [
              {
                "pattern": "^wb_[0-9a-f]{32}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Tail Id"
          },
          "registration": {
            "anyOf": [
              {
                "maxLength": 12,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Registration"
          }
        },
        "required": [
          "type_id",
          "icao",
          "configuration_id",
          "configuration_revision",
          "configuration_name",
          "seat_count",
          "tail_id",
          "registration"
        ],
        "title": "CalculationAircraft",
        "type": "object"
      },
      "CalculationAllocation": {
        "additionalProperties": false,
        "properties": {
          "origin": {
            "enum": [
              "saved",
              "proposed-not-saved"
            ],
            "title": "Origin",
            "type": "string"
          },
          "fuel_origin": {
            "enum": [
              "saved",
              "no-fuel-configuration",
              "proposed-not-saved"
            ],
            "title": "Fuel Origin",
            "type": "string"
          },
          "mission_patch": {
            "$ref": "#/$defs/CalculationMissionPatch"
          }
        },
        "required": [
          "origin",
          "fuel_origin",
          "mission_patch"
        ],
        "title": "CalculationAllocation",
        "type": "object"
      },
      "CalculationBinding": {
        "additionalProperties": false,
        "properties": {
          "id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Id",
            "type": "string"
          },
          "kind": {
            "enum": [
              "mission",
              "type",
              "configuration",
              "tail",
              "empty_record"
            ],
            "title": "Kind",
            "type": "string"
          },
          "revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 1,
            "title": "Revision",
            "type": "integer"
          }
        },
        "required": [
          "id",
          "kind",
          "revision"
        ],
        "title": "CalculationBinding",
        "type": "object"
      },
      "CalculationCGLimits": {
        "additionalProperties": false,
        "properties": {
          "forward": {
            "title": "Forward",
            "type": "number"
          },
          "aft": {
            "title": "Aft",
            "type": "number"
          }
        },
        "required": [
          "forward",
          "aft"
        ],
        "title": "CalculationCGLimits",
        "type": "object"
      },
      "CalculationCohortSummary": {
        "additionalProperties": false,
        "properties": {
          "status": {
            "enum": [
              "insufficient-data",
              "references-available",
              "empirical-mean",
              "indeterminate"
            ],
            "title": "Status",
            "type": "string"
          },
          "fingerprint": {
            "anyOf": [
              {
                "pattern": "^[0-9a-f]{64}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Fingerprint"
          },
          "empirical_sample_count": {
            "maximum": 4096,
            "minimum": 0,
            "title": "Empirical Sample Count",
            "type": "integer"
          },
          "exclusion_count": {
            "maximum": 16384,
            "minimum": 0,
            "title": "Exclusion Count",
            "type": "integer"
          },
          "warnings": {
            "items": {
              "maxLength": 512,
              "minLength": 1,
              "type": "string"
            },
            "maxItems": 16,
            "title": "Warnings",
            "type": "array"
          }
        },
        "required": [
          "status",
          "fingerprint",
          "empirical_sample_count",
          "exclusion_count",
          "warnings"
        ],
        "title": "CalculationCohortSummary",
        "type": "object"
      },
      "CalculationCoverage": {
        "additionalProperties": false,
        "properties": {
          "scope": {
            "const": "one-saved-mission-and-selected-aircraft-context",
            "title": "Scope",
            "type": "string"
          },
          "complete": {
            "title": "Complete",
            "type": "boolean"
          },
          "entered_fuel_path": {
            "title": "Entered Fuel Path",
            "type": "boolean"
          },
          "evaluated_fuel_paths": {
            "maximum": 8,
            "minimum": 0,
            "title": "Evaluated Fuel Paths",
            "type": "integer"
          },
          "evaluated_assignments": {
            "maximum": 32,
            "minimum": 0,
            "title": "Evaluated Assignments",
            "type": "integer"
          },
          "examined_seat_nodes": {
            "maximum": 20000,
            "minimum": 0,
            "title": "Examined Seat Nodes",
            "type": "integer"
          },
          "payload_work": {
            "maximum": 200000,
            "minimum": 0,
            "title": "Payload Work",
            "type": "integer"
          },
          "fuel_proposals": {
            "anyOf": [
              {
                "$ref": "#/$defs/FuelProposalCoverage"
              },
              {
                "type": "null"
              }
            ]
          },
          "limits": {
            "$ref": "#/$defs/CalculationLimits"
          }
        },
        "required": [
          "scope",
          "complete",
          "entered_fuel_path",
          "evaluated_fuel_paths",
          "evaluated_assignments",
          "examined_seat_nodes",
          "payload_work",
          "fuel_proposals",
          "limits"
        ],
        "title": "CalculationCoverage",
        "type": "object"
      },
      "CalculationEnvelopeCheck": {
        "additionalProperties": false,
        "properties": {
          "progress": {
            "maximum": 1,
            "minimum": 0,
            "title": "Progress",
            "type": "number"
          },
          "weight": {
            "exclusiveMinimum": 0,
            "title": "Weight",
            "type": "number"
          },
          "moment": {
            "title": "Moment",
            "type": "number"
          },
          "cg": {
            "title": "Cg",
            "type": "number"
          },
          "limits": {
            "anyOf": [
              {
                "$ref": "#/$defs/CalculationCGLimits"
              },
              {
                "type": "null"
              }
            ]
          },
          "withinEnvelope": {
            "title": "Withinenvelope",
            "type": "boolean"
          }
        },
        "required": [
          "progress",
          "weight",
          "moment",
          "cg",
          "limits",
          "withinEnvelope"
        ],
        "title": "CalculationEnvelopeCheck",
        "type": "object"
      },
      "CalculationEnvelopeResult": {
        "additionalProperties": false,
        "properties": {
          "withinEnvelope": {
            "title": "Withinenvelope",
            "type": "boolean"
          },
          "checks": {
            "items": {
              "$ref": "#/$defs/CalculationEnvelopeCheck"
            },
            "maxItems": 4096,
            "minItems": 2,
            "title": "Checks",
            "type": "array"
          }
        },
        "required": [
          "withinEnvelope",
          "checks"
        ],
        "title": "CalculationEnvelopeResult",
        "type": "object"
      },
      "CalculationEnvelopeRow": {
        "additionalProperties": false,
        "properties": {
          "weight": {
            "exclusiveMinimum": 0,
            "title": "Weight",
            "type": "number"
          },
          "forward": {
            "title": "Forward",
            "type": "number"
          },
          "aft": {
            "title": "Aft",
            "type": "number"
          }
        },
        "required": [
          "weight",
          "forward",
          "aft"
        ],
        "title": "CalculationEnvelopeRow",
        "type": "object"
      },
      "CalculationFuelMargin": {
        "additionalProperties": false,
        "properties": {
          "id": {
            "maxLength": 48,
            "minLength": 1,
            "pattern": "^[a-zA-Z0-9][a-zA-Z0-9_.-]*$",
            "title": "Id",
            "type": "string"
          },
          "progress": {
            "maximum": 1,
            "minimum": 0,
            "title": "Progress",
            "type": "number"
          },
          "maximum": {
            "minimum": 0,
            "title": "Maximum",
            "type": "number"
          },
          "imbalance": {
            "minimum": 0,
            "title": "Imbalance",
            "type": "number"
          },
          "margin": {
            "title": "Margin",
            "type": "number"
          },
          "withinLimit": {
            "title": "Withinlimit",
            "type": "boolean"
          }
        },
        "required": [
          "id",
          "progress",
          "maximum",
          "imbalance",
          "margin",
          "withinLimit"
        ],
        "title": "CalculationFuelMargin",
        "type": "object"
      },
      "CalculationKnot": {
        "additionalProperties": false,
        "properties": {
          "progress": {
            "maximum": 1,
            "minimum": 0,
            "title": "Progress",
            "type": "number"
          },
          "weight": {
            "exclusiveMinimum": 0,
            "title": "Weight",
            "type": "number"
          },
          "moment": {
            "title": "Moment",
            "type": "number"
          }
        },
        "required": [
          "progress",
          "weight",
          "moment"
        ],
        "title": "CalculationKnot",
        "type": "object"
      },
      "CalculationLimits": {
        "additionalProperties": false,
        "properties": {
          "fuel_plans": {
            "const": 8,
            "title": "Fuel Plans",
            "type": "integer"
          },
          "fuel_nodes": {
            "const": 256,
            "title": "Fuel Nodes",
            "type": "integer"
          },
          "fuel_work": {
            "const": 200000,
            "title": "Fuel Work",
            "type": "integer"
          },
          "evaluations": {
            "const": 32,
            "title": "Evaluations",
            "type": "integer"
          },
          "seat_nodes": {
            "const": 20000,
            "title": "Seat Nodes",
            "type": "integer"
          },
          "payload_nodes": {
            "const": 256,
            "title": "Payload Nodes",
            "type": "integer"
          },
          "payload_work": {
            "const": 200000,
            "title": "Payload Work",
            "type": "integer"
          }
        },
        "required": [
          "fuel_plans",
          "fuel_nodes",
          "fuel_work",
          "evaluations",
          "seat_nodes",
          "payload_nodes",
          "payload_work"
        ],
        "title": "CalculationLimits",
        "type": "object"
      },
      "CalculationMissionPatch": {
        "additionalProperties": false,
        "properties": {
          "occupant_seat_ids": {
            "items": {
              "maxLength": 48,
              "minLength": 1,
              "pattern": "^[a-zA-Z0-9][a-zA-Z0-9_.-]*$",
              "type": "string"
            },
            "maxItems": 8,
            "minItems": 1,
            "title": "Occupant Seat Ids",
            "type": "array"
          },
          "baggage_station_weights_lb": {
            "additionalProperties": false,
            "maxProperties": 32,
            "patternProperties": {
              "^[a-zA-Z0-9][a-zA-Z0-9_.-]*$": {
                "maximum": 1000000.0,
                "minimum": 0,
                "type": "number"
              }
            },
            "propertyNames": {
              "maxLength": 48,
              "minLength": 1
            },
            "title": "Baggage Station Weights Lb",
            "type": "object"
          },
          "fuel_states": {
            "items": {
              "$ref": "#/$defs/MissionFuelState"
            },
            "maxItems": 128,
            "title": "Fuel States",
            "type": "array"
          },
          "takeoff_progress": {
            "anyOf": [
              {
                "maximum": 1,
                "minimum": 0,
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Takeoff Progress"
          },
          "planned_burn_gallons": {
            "anyOf": [
              {
                "const": 0,
                "type": "integer"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Planned Burn Gallons"
          },
          "type_id": {
            "anyOf": [
              {
                "pattern": "^wb_[0-9a-f]{32}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Type Id"
          },
          "configuration_id": {
            "anyOf": [
              {
                "pattern": "^wb_[0-9a-f]{32}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Configuration Id"
          },
          "tail_id": {
            "anyOf": [
              {
                "pattern": "^wb_[0-9a-f]{32}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Tail Id"
          }
        },
        "required": [
          "occupant_seat_ids",
          "baggage_station_weights_lb",
          "fuel_states",
          "takeoff_progress"
        ],
        "title": "CalculationMissionPatch",
        "type": "object"
      },
      "CalculationPhaseMargin": {
        "additionalProperties": false,
        "properties": {
          "weight": {
            "minimum": 0,
            "title": "Weight",
            "type": "number"
          },
          "maximum": {
            "anyOf": [
              {
                "minimum": 0,
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Maximum"
          },
          "margin": {
            "anyOf": [
              {
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Margin"
          },
          "notApplicable": {
            "anyOf": [
              {
                "maxLength": 512,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Notapplicable"
          },
          "withinLimit": {
            "title": "Withinlimit",
            "type": "boolean"
          },
          "phase": {
            "enum": [
              "ramp",
              "takeoff",
              "landing",
              "zeroFuel"
            ],
            "title": "Phase",
            "type": "string"
          },
          "moment": {
            "title": "Moment",
            "type": "number"
          },
          "cg": {
            "title": "Cg",
            "type": "number"
          }
        },
        "required": [
          "weight",
          "maximum",
          "margin",
          "notApplicable",
          "withinLimit",
          "phase",
          "moment",
          "cg"
        ],
        "title": "CalculationPhaseMargin",
        "type": "object"
      },
      "CalculationPoint": {
        "additionalProperties": false,
        "properties": {
          "weight": {
            "exclusiveMinimum": 0,
            "title": "Weight",
            "type": "number"
          },
          "moment": {
            "title": "Moment",
            "type": "number"
          },
          "cg": {
            "title": "Cg",
            "type": "number"
          }
        },
        "required": [
          "weight",
          "moment",
          "cg"
        ],
        "title": "CalculationPoint",
        "type": "object"
      },
      "CalculationReport": {
        "additionalProperties": false,
        "properties": {
          "schema_version": {
            "const": "aviation/wb-calculation@1",
            "title": "Schema Version",
            "type": "string"
          },
          "mission": {
            "$ref": "#/$defs/CalculationBinding"
          },
          "aircraft": {
            "$ref": "#/$defs/CalculationAircraft"
          },
          "bindings": {
            "items": {
              "$ref": "#/$defs/CalculationBinding"
            },
            "maxItems": 5,
            "title": "Bindings",
            "type": "array"
          },
          "catalog_revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 0,
            "title": "Catalog Revision",
            "type": "integer"
          },
          "context_origin": {
            "enum": [
              "saved-mission",
              "proposed-target"
            ],
            "title": "Context Origin",
            "type": "string"
          },
          "source_target": {
            "anyOf": [
              {
                "$ref": "#/$defs/CalculationSourceTarget"
              },
              {
                "type": "null"
              }
            ]
          },
          "calculation_mode": {
            "enum": [
              "planning",
              "flight"
            ],
            "title": "Calculation Mode",
            "type": "string"
          },
          "fuel_path_mode": {
            "enum": [
              "mission",
              "static-carried"
            ],
            "title": "Fuel Path Mode",
            "type": "string"
          },
          "total_occupants": {
            "maximum": 8,
            "minimum": 1,
            "title": "Total Occupants",
            "type": "integer"
          },
          "occupants_include_crew": {
            "const": true,
            "title": "Occupants Include Crew",
            "type": "boolean"
          },
          "units": {
            "$ref": "#/$defs/CalculationUnits"
          },
          "status": {
            "enum": [
              "within-supplied-limits",
              "constraint-violation",
              "allocation-violation",
              "insufficient-data",
              "indeterminate"
            ],
            "title": "Status",
            "type": "string"
          },
          "data_basis": {
            "enum": [
              "tail-record",
              "compatible-cohort-mean",
              "manual-assumption",
              "published-typical",
              "handbook-example",
              "unresolved-estimate"
            ],
            "title": "Data Basis",
            "type": "string"
          },
          "source_admission": {
            "enum": [
              "not-evaluated",
              "admitted",
              "refused",
              "indeterminate"
            ],
            "title": "Source Admission",
            "type": "string"
          },
          "flight_eligibility": {
            "enum": [
              "not-evaluated",
              "ineligible-estimated-condition",
              "eligible-tail-data",
              "ineligible-source-data",
              "ineligible-loading"
            ],
            "title": "Flight Eligibility",
            "type": "string"
          },
          "tail_source_qualification": {
            "anyOf": [
              {
                "$ref": "#/$defs/TailSourceQualification"
              },
              {
                "type": "null"
              }
            ],
            "default": null
          },
          "estimate_basis": {
            "anyOf": [
              {
                "discriminator": {
                  "mapping": {
                    "compatible-cohort-mean": "#/$defs/MeanEstimateBasis",
                    "handbook-example": "#/$defs/ReferenceEstimateBasis",
                    "manual-assumption": "#/$defs/ReferenceEstimateBasis",
                    "published-typical": "#/$defs/ReferenceEstimateBasis"
                  },
                  "propertyName": "kind"
                },
                "oneOf": [
                  {
                    "$ref": "#/$defs/MeanEstimateBasis"
                  },
                  {
                    "$ref": "#/$defs/ReferenceEstimateBasis"
                  }
                ]
              },
              {
                "type": "null"
              }
            ],
            "title": "Estimate Basis"
          },
          "cohort_summary": {
            "anyOf": [
              {
                "$ref": "#/$defs/CalculationCohortSummary"
              },
              {
                "type": "null"
              }
            ]
          },
          "coverage": {
            "$ref": "#/$defs/CalculationCoverage"
          },
          "assumptions": {
            "items": {
              "discriminator": {
                "mapping": {
                  "no-fuel-configuration": "#/$defs/NoFuelAssumption",
                  "occupant-average": "#/$defs/OccupantAverageAssumption",
                  "proposed-aircraft-context": "#/$defs/ProposedTargetAssumption",
                  "proposed-fuel-management": "#/$defs/FuelManagementAssumption",
                  "static-carried-load": "#/$defs/StaticCarriedAssumption"
                },
                "propertyName": "kind"
              },
              "oneOf": [
                {
                  "$ref": "#/$defs/OccupantAverageAssumption"
                },
                {
                  "$ref": "#/$defs/NoFuelAssumption"
                },
                {
                  "$ref": "#/$defs/StaticCarriedAssumption"
                },
                {
                  "$ref": "#/$defs/FuelManagementAssumption"
                },
                {
                  "$ref": "#/$defs/ProposedTargetAssumption"
                }
              ]
            },
            "maxItems": 16,
            "title": "Assumptions",
            "type": "array"
          },
          "fuel": {
            "anyOf": [
              {
                "$ref": "#/$defs/MissionFuelPreview"
              },
              {
                "type": "null"
              }
            ]
          },
          "envelope": {
            "items": {
              "$ref": "#/$defs/CalculationEnvelopeRow"
            },
            "maxItems": 256,
            "title": "Envelope",
            "type": "array"
          },
          "result_role": {
            "anyOf": [
              {
                "enum": [
                  "witness",
                  "example-failure"
                ],
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Result Role"
          },
          "result": {
            "anyOf": [
              {
                "$ref": "#/$defs/LoadingCalculation"
              },
              {
                "type": "null"
              }
            ]
          },
          "allocation": {
            "anyOf": [
              {
                "$ref": "#/$defs/CalculationAllocation"
              },
              {
                "type": "null"
              }
            ]
          },
          "missing": {
            "items": {
              "maxLength": 512,
              "minLength": 1,
              "type": "string"
            },
            "maxItems": 512,
            "title": "Missing",
            "type": "array"
          },
          "violations": {
            "items": {
              "maxLength": 512,
              "minLength": 1,
              "type": "string"
            },
            "maxItems": 512,
            "title": "Violations",
            "type": "array"
          }
        },
        "required": [
          "schema_version",
          "mission",
          "aircraft",
          "bindings",
          "catalog_revision",
          "context_origin",
          "source_target",
          "calculation_mode",
          "fuel_path_mode",
          "total_occupants",
          "occupants_include_crew",
          "units",
          "status",
          "data_basis",
          "source_admission",
          "flight_eligibility",
          "estimate_basis",
          "cohort_summary",
          "coverage",
          "assumptions",
          "fuel",
          "envelope",
          "result_role",
          "result",
          "allocation",
          "missing",
          "violations"
        ],
        "title": "CalculationReport",
        "type": "object"
      },
      "CalculationSourceTarget": {
        "additionalProperties": false,
        "properties": {
          "type_id": {
            "anyOf": [
              {
                "pattern": "^wb_[0-9a-f]{32}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Type Id"
          },
          "configuration_id": {
            "anyOf": [
              {
                "pattern": "^wb_[0-9a-f]{32}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Configuration Id"
          },
          "tail_id": {
            "anyOf": [
              {
                "pattern": "^wb_[0-9a-f]{32}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Tail Id"
          }
        },
        "required": [
          "type_id",
          "configuration_id",
          "tail_id"
        ],
        "title": "CalculationSourceTarget",
        "type": "object"
      },
      "CalculationStationMargin": {
        "additionalProperties": false,
        "properties": {
          "weight": {
            "minimum": 0,
            "title": "Weight",
            "type": "number"
          },
          "maximum": {
            "anyOf": [
              {
                "minimum": 0,
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Maximum"
          },
          "margin": {
            "anyOf": [
              {
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Margin"
          },
          "notApplicable": {
            "anyOf": [
              {
                "maxLength": 512,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Notapplicable"
          },
          "withinLimit": {
            "title": "Withinlimit",
            "type": "boolean"
          },
          "id": {
            "maxLength": 48,
            "minLength": 1,
            "pattern": "^[a-zA-Z0-9][a-zA-Z0-9_.-]*$",
            "title": "Id",
            "type": "string"
          }
        },
        "required": [
          "weight",
          "maximum",
          "margin",
          "notApplicable",
          "withinLimit",
          "id"
        ],
        "title": "CalculationStationMargin",
        "type": "object"
      },
      "CalculationUnits": {
        "additionalProperties": false,
        "properties": {
          "mass": {
            "const": "lb",
            "title": "Mass",
            "type": "string"
          },
          "arm": {
            "const": "in",
            "title": "Arm",
            "type": "string"
          },
          "moment": {
            "const": "lb-in",
            "title": "Moment",
            "type": "string"
          },
          "fuel": {
            "const": "US-gal",
            "title": "Fuel",
            "type": "string"
          },
          "fuel_rate": {
            "const": "US-gal/h",
            "title": "Fuel Rate",
            "type": "string"
          }
        },
        "required": [
          "mass",
          "arm",
          "moment",
          "fuel",
          "fuel_rate"
        ],
        "title": "CalculationUnits",
        "type": "object"
      },
      "CohortAlias": {
        "additionalProperties": false,
        "properties": {
          "id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Id",
            "type": "string"
          },
          "revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 1,
            "title": "Revision",
            "type": "integer"
          }
        },
        "required": [
          "id",
          "revision"
        ],
        "title": "CohortAlias",
        "type": "object"
      },
      "CohortCondition": {
        "additionalProperties": false,
        "description": "Canonical empty condition: weight in lb, moment in lb-in, cg in signed inches.",
        "properties": {
          "weight": {
            "exclusiveMinimum": 0,
            "maximum": 1000000.0,
            "title": "Weight",
            "type": "number"
          },
          "moment": {
            "maximum": 1000000000000.0,
            "minimum": -1000000000000.0,
            "title": "Moment",
            "type": "number"
          },
          "cg": {
            "title": "Cg",
            "type": "number"
          }
        },
        "required": [
          "weight",
          "moment",
          "cg"
        ],
        "title": "CohortCondition",
        "type": "object"
      },
      "CohortContributor": {
        "additionalProperties": false,
        "properties": {
          "id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Id",
            "type": "string"
          },
          "revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 1,
            "title": "Revision",
            "type": "integer"
          },
          "observed_on": {
            "format": "date",
            "pattern": "^\\d{4}-\\d{2}-\\d{2}$",
            "title": "Observed On",
            "type": "string"
          },
          "source_id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Source Id",
            "type": "string"
          }
        },
        "required": [
          "id",
          "revision",
          "observed_on",
          "source_id"
        ],
        "title": "CohortContributor",
        "type": "object"
      },
      "CohortDates": {
        "additionalProperties": false,
        "properties": {
          "first": {
            "anyOf": [
              {
                "format": "date",
                "pattern": "^\\d{4}-\\d{2}-\\d{2}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "First"
          },
          "last": {
            "anyOf": [
              {
                "format": "date",
                "pattern": "^\\d{4}-\\d{2}-\\d{2}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Last"
          }
        },
        "required": [
          "first",
          "last"
        ],
        "title": "CohortDates",
        "type": "object"
      },
      "CohortReference": {
        "additionalProperties": false,
        "properties": {
          "id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Id",
            "type": "string"
          },
          "revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 1,
            "title": "Revision",
            "type": "integer"
          },
          "basis": {
            "enum": [
              "manual-assumption",
              "published-typical",
              "handbook-example"
            ],
            "title": "Basis",
            "type": "string"
          },
          "condition": {
            "anyOf": [
              {
                "$ref": "#/$defs/CohortCondition"
              },
              {
                "type": "null"
              }
            ]
          },
          "fuel_burn_gph": {
            "anyOf": [
              {
                "exclusiveMinimum": 0,
                "maximum": 100000,
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Fuel Burn Gph"
          },
          "fuel_phase": {
            "enum": [
              "cruise",
              "climb",
              "taxi",
              "mixed",
              "unspecified"
            ],
            "title": "Fuel Phase",
            "type": "string"
          },
          "fuel_conditions": {
            "anyOf": [
              {
                "maxLength": 256,
                "minLength": 1,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Fuel Conditions"
          },
          "source_ids": {
            "items": {
              "pattern": "^wb_[0-9a-f]{32}$",
              "type": "string"
            },
            "maxItems": 4096,
            "title": "Source Ids",
            "type": "array"
          },
          "aliases": {
            "items": {
              "$ref": "#/$defs/CohortAlias"
            },
            "maxItems": 4096,
            "title": "Aliases",
            "type": "array"
          }
        },
        "required": [
          "id",
          "revision",
          "basis",
          "condition",
          "fuel_burn_gph",
          "fuel_phase",
          "fuel_conditions",
          "source_ids",
          "aliases"
        ],
        "title": "CohortReference",
        "type": "object"
      },
      "CohortStatistics": {
        "additionalProperties": false,
        "properties": {
          "count": {
            "maximum": 4096,
            "minimum": 0,
            "title": "Count",
            "type": "integer"
          },
          "mean": {
            "anyOf": [
              {
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Mean"
          },
          "minimum": {
            "anyOf": [
              {
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Minimum"
          },
          "maximum": {
            "anyOf": [
              {
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Maximum"
          },
          "sample_stddev": {
            "anyOf": [
              {
                "minimum": 0,
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Sample Stddev"
          }
        },
        "required": [
          "count",
          "mean",
          "minimum",
          "maximum",
          "sample_stddev"
        ],
        "title": "CohortStatistics",
        "type": "object"
      },
      "FuelManagementAssumption": {
        "additionalProperties": false,
        "properties": {
          "kind": {
            "const": "proposed-fuel-management",
            "title": "Kind",
            "type": "string"
          },
          "approved_procedure": {
            "const": false,
            "title": "Approved Procedure",
            "type": "boolean"
          },
          "abstract_progress_not_elapsed_time": {
            "const": true,
            "title": "Abstract Progress Not Elapsed Time",
            "type": "boolean"
          }
        },
        "required": [
          "kind",
          "approved_procedure",
          "abstract_progress_not_elapsed_time"
        ],
        "title": "FuelManagementAssumption",
        "type": "object"
      },
      "FuelNumbers": {
        "additionalProperties": false,
        "properties": {
          "rampGallons": {
            "minimum": 0,
            "title": "Rampgallons",
            "type": "number"
          },
          "takeoffGallons": {
            "minimum": 0,
            "title": "Takeoffgallons",
            "type": "number"
          },
          "landingGallons": {
            "anyOf": [
              {
                "minimum": 0,
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Landinggallons"
          },
          "totalBurnGallons": {
            "anyOf": [
              {
                "minimum": 0,
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Totalburngallons"
          },
          "taxiGallons": {
            "minimum": 0,
            "title": "Taxigallons",
            "type": "number"
          },
          "climbGallons": {
            "anyOf": [
              {
                "minimum": 0,
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Climbgallons"
          },
          "cruiseGallons": {
            "anyOf": [
              {
                "minimum": 0,
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Cruisegallons"
          },
          "reserveGallons": {
            "anyOf": [
              {
                "minimum": 0,
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Reservegallons"
          }
        },
        "required": [
          "rampGallons",
          "takeoffGallons",
          "landingGallons",
          "totalBurnGallons",
          "taxiGallons",
          "climbGallons",
          "cruiseGallons",
          "reserveGallons"
        ],
        "title": "FuelNumbers",
        "type": "object"
      },
      "FuelProposalCoverage": {
        "additionalProperties": false,
        "properties": {
          "complete": {
            "const": false,
            "title": "Complete",
            "type": "boolean"
          },
          "proposals": {
            "maximum": 8,
            "minimum": 0,
            "title": "Proposals",
            "type": "integer"
          },
          "examined_nodes": {
            "maximum": 256,
            "minimum": 0,
            "title": "Examined Nodes",
            "type": "integer"
          },
          "work": {
            "maximum": 200000,
            "minimum": 0,
            "title": "Work",
            "type": "integer"
          },
          "reason": {
            "maxLength": 64,
            "title": "Reason",
            "type": "string"
          }
        },
        "required": [
          "complete",
          "proposals",
          "examined_nodes",
          "work",
          "reason"
        ],
        "title": "FuelProposalCoverage",
        "type": "object"
      },
      "FuelRateBinding": {
        "additionalProperties": false,
        "properties": {
          "id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Id",
            "type": "string"
          },
          "revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 1,
            "title": "Revision",
            "type": "integer"
          },
          "kind": {
            "enum": [
              "mission",
              "tail",
              "configuration",
              "type"
            ],
            "title": "Kind",
            "type": "string"
          },
          "origin": {
            "enum": [
              "mission-override",
              "selected-catalog",
              "reserve-explicit",
              "same-as-cruise"
            ],
            "title": "Origin",
            "type": "string"
          },
          "label": {
            "maxLength": 256,
            "minLength": 1,
            "title": "Label",
            "type": "string"
          },
          "gph": {
            "anyOf": [
              {
                "exclusiveMinimum": 0,
                "maximum": 100000,
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Gph"
          },
          "phase": {
            "enum": [
              "cruise",
              "climb",
              "taxi",
              "mixed",
              "unspecified",
              "reserve-planning"
            ],
            "title": "Phase",
            "type": "string"
          },
          "conditions": {
            "anyOf": [
              {
                "maxLength": 256,
                "minLength": 1,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Conditions"
          },
          "source_ids": {
            "items": {
              "pattern": "^wb_[0-9a-f]{32}$",
              "type": "string"
            },
            "maxItems": 64,
            "title": "Source Ids",
            "type": "array"
          },
          "state": {
            "enum": [
              "draft",
              "candidate",
              "entered",
              "reviewed",
              "rejected",
              "archived"
            ],
            "title": "State",
            "type": "string"
          }
        },
        "required": [
          "id",
          "revision",
          "kind",
          "origin",
          "label",
          "gph",
          "phase",
          "conditions",
          "source_ids",
          "state"
        ],
        "title": "FuelRateBinding",
        "type": "object"
      },
      "FuelRecordBinding": {
        "additionalProperties": false,
        "properties": {
          "id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Id",
            "type": "string"
          },
          "revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 1,
            "title": "Revision",
            "type": "integer"
          },
          "kind": {
            "enum": [
              "mission",
              "tail",
              "configuration",
              "type"
            ],
            "title": "Kind",
            "type": "string"
          }
        },
        "required": [
          "id",
          "revision",
          "kind"
        ],
        "title": "FuelRecordBinding",
        "type": "object"
      },
      "LoadingCalculation": {
        "additionalProperties": false,
        "properties": {
          "withinLimits": {
            "title": "Withinlimits",
            "type": "boolean"
          },
          "zeroFuel": {
            "$ref": "#/$defs/CalculationPoint"
          },
          "knots": {
            "items": {
              "$ref": "#/$defs/CalculationKnot"
            },
            "maxItems": 256,
            "minItems": 2,
            "title": "Knots",
            "type": "array"
          },
          "envelope": {
            "$ref": "#/$defs/CalculationEnvelopeResult"
          },
          "phaseConditions": {
            "items": {
              "$ref": "#/$defs/CalculationPhaseMargin"
            },
            "maxItems": 4,
            "minItems": 4,
            "title": "Phaseconditions",
            "type": "array"
          },
          "stationMargins": {
            "items": {
              "$ref": "#/$defs/CalculationStationMargin"
            },
            "maxItems": 32,
            "title": "Stationmargins",
            "type": "array"
          },
          "groupMargins": {
            "items": {
              "$ref": "#/$defs/CalculationStationMargin"
            },
            "maxItems": 32,
            "title": "Groupmargins",
            "type": "array"
          },
          "fuelRuleMargins": {
            "items": {
              "$ref": "#/$defs/CalculationFuelMargin"
            },
            "maxItems": 8192,
            "title": "Fuelrulemargins",
            "type": "array"
          }
        },
        "required": [
          "withinLimits",
          "zeroFuel",
          "knots",
          "envelope",
          "phaseConditions",
          "stationMargins",
          "groupMargins",
          "fuelRuleMargins"
        ],
        "title": "LoadingCalculation",
        "type": "object"
      },
      "MeanEstimateBasis": {
        "additionalProperties": false,
        "properties": {
          "kind": {
            "const": "compatible-cohort-mean",
            "title": "Kind",
            "type": "string"
          },
          "planning_only": {
            "const": true,
            "title": "Planning Only",
            "type": "boolean"
          },
          "configuration_id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Configuration Id",
            "type": "string"
          },
          "configuration_revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 1,
            "title": "Configuration Revision",
            "type": "integer"
          },
          "catalog_revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 0,
            "title": "Catalog Revision",
            "type": "integer"
          },
          "fingerprint": {
            "anyOf": [
              {
                "pattern": "^[0-9a-f]{64}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Fingerprint"
          },
          "empirical_sample_count": {
            "maximum": 4096,
            "minimum": 0,
            "title": "Empirical Sample Count",
            "type": "integer"
          },
          "condition": {
            "anyOf": [
              {
                "$ref": "#/$defs/CohortCondition"
              },
              {
                "type": "null"
              }
            ]
          },
          "empty_weight_lb": {
            "$ref": "#/$defs/CohortStatistics"
          },
          "empty_moment_lb_in": {
            "$ref": "#/$defs/CohortStatistics"
          },
          "paired_sample_covariance": {
            "anyOf": [
              {
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Paired Sample Covariance"
          },
          "contributors": {
            "items": {
              "$ref": "#/$defs/CohortContributor"
            },
            "maxItems": 4096,
            "title": "Contributors",
            "type": "array"
          },
          "observation_dates": {
            "$ref": "#/$defs/CohortDates"
          },
          "population_confidence_established": {
            "const": false,
            "title": "Population Confidence Established",
            "type": "boolean"
          }
        },
        "required": [
          "kind",
          "planning_only",
          "configuration_id",
          "configuration_revision",
          "catalog_revision",
          "fingerprint",
          "empirical_sample_count",
          "condition",
          "empty_weight_lb",
          "empty_moment_lb_in",
          "paired_sample_covariance",
          "contributors",
          "observation_dates",
          "population_confidence_established"
        ],
        "title": "MeanEstimateBasis",
        "type": "object"
      },
      "MissionFuelPreview": {
        "additionalProperties": false,
        "properties": {
          "schema_version": {
            "const": "aviation/wb-mission-fuel@1",
            "title": "Schema Version",
            "type": "string"
          },
          "planning_only": {
            "const": true,
            "title": "Planning Only",
            "type": "boolean"
          },
          "status": {
            "enum": [
              "calculated",
              "partial",
              "insufficient-data"
            ],
            "title": "Status",
            "type": "string"
          },
          "catalog_revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 0,
            "title": "Catalog Revision",
            "type": "integer"
          },
          "mission": {
            "$ref": "#/$defs/FuelRecordBinding"
          },
          "context": {
            "items": {
              "$ref": "#/$defs/FuelRecordBinding"
            },
            "maxItems": 3,
            "title": "Context",
            "type": "array"
          },
          "selected_rate": {
            "anyOf": [
              {
                "$ref": "#/$defs/FuelRateBinding"
              },
              {
                "type": "null"
              }
            ]
          },
          "reserve_rate": {
            "anyOf": [
              {
                "$ref": "#/$defs/FuelRateBinding"
              },
              {
                "type": "null"
              }
            ]
          },
          "fuel": {
            "anyOf": [
              {
                "$ref": "#/$defs/FuelNumbers"
              },
              {
                "type": "null"
              }
            ]
          },
          "missing": {
            "items": {
              "maxLength": 256,
              "minLength": 1,
              "type": "string"
            },
            "maxItems": 16,
            "title": "Missing",
            "type": "array"
          },
          "warnings": {
            "items": {
              "maxLength": 256,
              "minLength": 1,
              "type": "string"
            },
            "maxItems": 16,
            "title": "Warnings",
            "type": "array"
          },
          "unused_fields": {
            "items": {
              "maxLength": 256,
              "minLength": 1,
              "type": "string"
            },
            "maxItems": 16,
            "title": "Unused Fields",
            "type": "array"
          }
        },
        "required": [
          "schema_version",
          "planning_only",
          "status",
          "catalog_revision",
          "mission",
          "context",
          "selected_rate",
          "reserve_rate",
          "fuel",
          "missing",
          "warnings",
          "unused_fields"
        ],
        "title": "MissionFuelPreview",
        "type": "object"
      },
      "MissionFuelState": {
        "additionalProperties": false,
        "properties": {
          "progress": {
            "maximum": 1,
            "minimum": 0,
            "title": "Progress",
            "type": "number"
          },
          "tank_gallons": {
            "additionalProperties": false,
            "maxProperties": 8,
            "minProperties": 1,
            "patternProperties": {
              "^[a-zA-Z0-9][a-zA-Z0-9_.-]*$": {
                "maximum": 100000,
                "minimum": 0,
                "type": "number"
              }
            },
            "propertyNames": {
              "maxLength": 48,
              "minLength": 1
            },
            "title": "Tank Gallons",
            "type": "object"
          }
        },
        "required": [
          "progress",
          "tank_gallons"
        ],
        "title": "MissionFuelState",
        "type": "object"
      },
      "MissionSearchCandidate": {
        "additionalProperties": false,
        "properties": {
          "target": {
            "$ref": "#/$defs/MissionSearchTarget"
          },
          "status": {
            "enum": [
              "within-supplied-limits",
              "constraint-violation",
              "allocation-violation",
              "insufficient-data",
              "indeterminate"
            ],
            "title": "Status",
            "type": "string"
          },
          "rank": {
            "maximum": 4,
            "minimum": 1,
            "title": "Rank",
            "type": "integer"
          },
          "rank_metric": {
            "$ref": "#/$defs/MissionSearchRankMetric"
          },
          "report": {
            "anyOf": [
              {
                "$ref": "#/$defs/CalculationReport"
              },
              {
                "type": "null"
              }
            ]
          },
          "missing": {
            "items": {
              "maxLength": 512,
              "minLength": 1,
              "type": "string"
            },
            "maxItems": 512,
            "title": "Missing",
            "type": "array"
          }
        },
        "required": [
          "target",
          "status",
          "rank",
          "rank_metric",
          "report",
          "missing"
        ],
        "title": "MissionSearchCandidate",
        "type": "object"
      },
      "MissionSearchCoverage": {
        "additionalProperties": false,
        "properties": {
          "scope": {
            "const": "one-cursor-bounded-page",
            "title": "Scope",
            "type": "string"
          },
          "starts_at_catalog_beginning": {
            "title": "Starts At Catalog Beginning",
            "type": "boolean"
          },
          "all_remaining_enumerated": {
            "title": "All Remaining Enumerated",
            "type": "boolean"
          },
          "verification_complete": {
            "title": "Verification Complete",
            "type": "boolean"
          },
          "outcomes_complete": {
            "title": "Outcomes Complete",
            "type": "boolean"
          },
          "response_limited": {
            "title": "Response Limited",
            "type": "boolean"
          },
          "enumerated_candidates": {
            "maximum": 4,
            "minimum": 0,
            "title": "Enumerated Candidates",
            "type": "integer"
          },
          "captured_contexts": {
            "maximum": 4,
            "minimum": 0,
            "title": "Captured Contexts",
            "type": "integer"
          },
          "calculated_reports": {
            "maximum": 4,
            "minimum": 0,
            "title": "Calculated Reports",
            "type": "integer"
          },
          "returned_candidates": {
            "maximum": 4,
            "minimum": 0,
            "title": "Returned Candidates",
            "type": "integer"
          },
          "ranking_scope": {
            "const": "returned-page",
            "title": "Ranking Scope",
            "type": "string"
          },
          "enumeration_order": {
            "const": "tail-first-then-ASCII-record-id",
            "title": "Enumeration Order",
            "type": "string"
          },
          "rank_ties": {
            "const": "equal-status-group-quality-and-margin-share-rank",
            "title": "Rank Ties",
            "type": "string"
          }
        },
        "required": [
          "scope",
          "starts_at_catalog_beginning",
          "all_remaining_enumerated",
          "verification_complete",
          "outcomes_complete",
          "response_limited",
          "enumerated_candidates",
          "captured_contexts",
          "calculated_reports",
          "returned_candidates",
          "ranking_scope",
          "enumeration_order",
          "rank_ties"
        ],
        "title": "MissionSearchCoverage",
        "type": "object"
      },
      "MissionSearchCursor": {
        "additionalProperties": false,
        "properties": {
          "after_kind": {
            "enum": [
              "tail",
              "configuration"
            ],
            "title": "After Kind",
            "type": "string"
          },
          "after_id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "After Id",
            "type": "string"
          },
          "catalog_revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 0,
            "title": "Catalog Revision",
            "type": "integer"
          },
          "query_sha256": {
            "pattern": "^[0-9a-f]{64}$",
            "title": "Query Sha256",
            "type": "string"
          }
        },
        "required": [
          "after_kind",
          "after_id",
          "catalog_revision",
          "query_sha256"
        ],
        "title": "MissionSearchCursor",
        "type": "object"
      },
      "MissionSearchLoad": {
        "additionalProperties": false,
        "properties": {
          "total_occupants": {
            "maximum": 8,
            "minimum": 1,
            "title": "Total Occupants",
            "type": "integer"
          },
          "occupant_weight_mode": {
            "enum": [
              "assumed-average",
              "individual"
            ],
            "title": "Occupant Weight Mode",
            "type": "string"
          },
          "assumed_occupant_weight_lb": {
            "anyOf": [
              {
                "maximum": 1000000.0,
                "minimum": 0,
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Assumed Occupant Weight Lb"
          },
          "occupant_weights_lb": {
            "items": {
              "maximum": 1000000.0,
              "minimum": 0,
              "type": "number"
            },
            "maxItems": 8,
            "title": "Occupant Weights Lb",
            "type": "array"
          },
          "baggage_weight_lb": {
            "maximum": 1000000.0,
            "minimum": 0,
            "title": "Baggage Weight Lb",
            "type": "number"
          },
          "fuel_input_mode": {
            "enum": [
              "explicit-gallons",
              "duration"
            ],
            "title": "Fuel Input Mode",
            "type": "string"
          },
          "fuel_gallons": {
            "anyOf": [
              {
                "maximum": 100000,
                "minimum": 0,
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Fuel Gallons"
          },
          "duration_hours": {
            "anyOf": [
              {
                "minimum": 0,
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Duration Hours"
          }
        },
        "required": [
          "total_occupants",
          "occupant_weight_mode",
          "assumed_occupant_weight_lb",
          "occupant_weights_lb",
          "baggage_weight_lb",
          "fuel_input_mode",
          "fuel_gallons",
          "duration_hours"
        ],
        "title": "MissionSearchLoad",
        "type": "object"
      },
      "MissionSearchRankMetric": {
        "additionalProperties": false,
        "properties": {
          "status_group": {
            "enum": [
              "fit",
              "violation",
              "insufficient-data",
              "indeterminate"
            ],
            "title": "Status Group",
            "type": "string"
          },
          "data_quality": {
            "enum": [
              "actual-tail",
              "empirical-mean",
              "published-typical",
              "handbook-example",
              "manual-assumption",
              "unresolved"
            ],
            "title": "Data Quality",
            "type": "string"
          },
          "minimum_weight_margin_lb": {
            "anyOf": [
              {
                "type": "number"
              },
              {
                "type": "null"
              }
            ],
            "title": "Minimum Weight Margin Lb"
          }
        },
        "required": [
          "status_group",
          "data_quality",
          "minimum_weight_margin_lb"
        ],
        "title": "MissionSearchRankMetric",
        "type": "object"
      },
      "MissionSearchTarget": {
        "additionalProperties": false,
        "properties": {
          "kind": {
            "enum": [
              "tail",
              "configuration"
            ],
            "title": "Kind",
            "type": "string"
          },
          "id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Id",
            "type": "string"
          },
          "revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 1,
            "title": "Revision",
            "type": "integer"
          },
          "label": {
            "maxLength": 256,
            "minLength": 1,
            "title": "Label",
            "type": "string"
          }
        },
        "required": [
          "kind",
          "id",
          "revision",
          "label"
        ],
        "title": "MissionSearchTarget",
        "type": "object"
      },
      "NoFuelAssumption": {
        "additionalProperties": false,
        "properties": {
          "kind": {
            "const": "no-fuel-configuration",
            "title": "Kind",
            "type": "string"
          },
          "zero_landing_from_zero_carried": {
            "const": true,
            "title": "Zero Landing From Zero Carried",
            "type": "boolean"
          }
        },
        "required": [
          "kind",
          "zero_landing_from_zero_carried"
        ],
        "title": "NoFuelAssumption",
        "type": "object"
      },
      "OccupantAverageAssumption": {
        "additionalProperties": false,
        "properties": {
          "kind": {
            "const": "occupant-average",
            "title": "Kind",
            "type": "string"
          },
          "weight_lb": {
            "maximum": 1000000.0,
            "minimum": 0,
            "title": "Weight Lb",
            "type": "number"
          },
          "occupants": {
            "maximum": 8,
            "minimum": 1,
            "title": "Occupants",
            "type": "integer"
          },
          "includes_pilot_and_crew": {
            "const": true,
            "title": "Includes Pilot And Crew",
            "type": "boolean"
          }
        },
        "required": [
          "kind",
          "weight_lb",
          "occupants",
          "includes_pilot_and_crew"
        ],
        "title": "OccupantAverageAssumption",
        "type": "object"
      },
      "ProposedTargetAssumption": {
        "additionalProperties": false,
        "properties": {
          "kind": {
            "const": "proposed-aircraft-context",
            "title": "Kind",
            "type": "string"
          },
          "saved_placements_ignored": {
            "const": true,
            "title": "Saved Placements Ignored",
            "type": "boolean"
          }
        },
        "required": [
          "kind",
          "saved_placements_ignored"
        ],
        "title": "ProposedTargetAssumption",
        "type": "object"
      },
      "ReferenceEstimateBasis": {
        "additionalProperties": false,
        "properties": {
          "kind": {
            "enum": [
              "manual-assumption",
              "published-typical",
              "handbook-example"
            ],
            "title": "Kind",
            "type": "string"
          },
          "planning_only": {
            "const": true,
            "title": "Planning Only",
            "type": "boolean"
          },
          "configuration_id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Configuration Id",
            "type": "string"
          },
          "configuration_revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 1,
            "title": "Configuration Revision",
            "type": "integer"
          },
          "catalog_revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 0,
            "title": "Catalog Revision",
            "type": "integer"
          },
          "fingerprint": {
            "anyOf": [
              {
                "pattern": "^[0-9a-f]{64}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Fingerprint"
          },
          "empirical_sample_count": {
            "const": 0,
            "title": "Empirical Sample Count",
            "type": "integer"
          },
          "condition": {
            "anyOf": [
              {
                "$ref": "#/$defs/CohortCondition"
              },
              {
                "type": "null"
              }
            ]
          },
          "reference": {
            "$ref": "#/$defs/CohortReference"
          }
        },
        "required": [
          "kind",
          "planning_only",
          "configuration_id",
          "configuration_revision",
          "catalog_revision",
          "fingerprint",
          "empirical_sample_count",
          "condition",
          "reference"
        ],
        "title": "ReferenceEstimateBasis",
        "type": "object"
      },
      "StaticCarriedAssumption": {
        "additionalProperties": false,
        "properties": {
          "kind": {
            "const": "static-carried-load",
            "title": "Kind",
            "type": "string"
          },
          "trip_burn_modelled": {
            "const": false,
            "title": "Trip Burn Modelled",
            "type": "boolean"
          },
          "taxi_burn_modelled": {
            "const": false,
            "title": "Taxi Burn Modelled",
            "type": "boolean"
          },
          "zero_burn_for_static_calculation": {
            "const": true,
            "title": "Zero Burn For Static Calculation",
            "type": "boolean"
          },
          "flight_range_or_endurance_calculated": {
            "const": false,
            "title": "Flight Range Or Endurance Calculated",
            "type": "boolean"
          }
        },
        "required": [
          "kind",
          "trip_burn_modelled",
          "taxi_burn_modelled",
          "zero_burn_for_static_calculation",
          "flight_range_or_endurance_calculated"
        ],
        "title": "StaticCarriedAssumption",
        "type": "object"
      },
      "TailSourceBinding": {
        "additionalProperties": false,
        "properties": {
          "record_id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Record Id",
            "type": "string"
          },
          "source_id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Source Id",
            "type": "string"
          },
          "source_revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 1,
            "title": "Source Revision",
            "type": "integer"
          },
          "fingerprint": {
            "pattern": "^[0-9a-f]{64}$",
            "title": "Fingerprint",
            "type": "string"
          }
        },
        "required": [
          "record_id",
          "source_id",
          "source_revision",
          "fingerprint"
        ],
        "title": "TailSourceBinding",
        "type": "object"
      },
      "TailSourceQualification": {
        "additionalProperties": false,
        "properties": {
          "status": {
            "enum": [
              "admitted",
              "refused",
              "indeterminate"
            ],
            "title": "Status",
            "type": "string"
          },
          "missing": {
            "items": {
              "maxLength": 512,
              "minLength": 1,
              "type": "string"
            },
            "maxItems": 512,
            "title": "Missing",
            "type": "array"
          },
          "records": {
            "items": {
              "$ref": "#/$defs/TailSourceRecord"
            },
            "maxItems": 4,
            "title": "Records",
            "type": "array"
          },
          "sources": {
            "items": {
              "$ref": "#/$defs/TailSourceBinding"
            },
            "maxItems": 256,
            "title": "Sources",
            "type": "array"
          },
          "fingerprint": {
            "anyOf": [
              {
                "pattern": "^[0-9a-f]{64}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Fingerprint"
          },
          "flight_approval": {
            "const": false,
            "title": "Flight Approval",
            "type": "boolean"
          },
          "independent_value_verification": {
            "const": false,
            "title": "Independent Value Verification",
            "type": "boolean"
          }
        },
        "required": [
          "status",
          "missing",
          "records",
          "sources",
          "fingerprint",
          "flight_approval",
          "independent_value_verification"
        ],
        "title": "TailSourceQualification",
        "type": "object"
      },
      "TailSourceRecord": {
        "additionalProperties": false,
        "properties": {
          "id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Id",
            "type": "string"
          },
          "kind": {
            "enum": [
              "type",
              "configuration",
              "tail",
              "empty_record"
            ],
            "title": "Kind",
            "type": "string"
          },
          "revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 1,
            "title": "Revision",
            "type": "integer"
          },
          "receipt": {
            "pattern": "^[0-9a-f]{64}$",
            "title": "Receipt",
            "type": "string"
          }
        },
        "required": [
          "id",
          "kind",
          "revision",
          "receipt"
        ],
        "title": "TailSourceRecord",
        "type": "object"
      }
    },
    "additionalProperties": false,
    "properties": {
      "schema_version": {
        "const": "aviation/wb-mission-search@1",
        "title": "Schema Version",
        "type": "string"
      },
      "planning_only": {
        "const": true,
        "title": "Planning Only",
        "type": "boolean"
      },
      "mission": {
        "$ref": "#/$defs/CalculationBinding"
      },
      "catalog_revision": {
        "maximum": Number("9223372036854775807"),
        "minimum": 0,
        "title": "Catalog Revision",
        "type": "integer"
      },
      "query_sha256": {
        "pattern": "^[0-9a-f]{64}$",
        "title": "Query Sha256",
        "type": "string"
      },
      "reference_policy": {
        "enum": [
          "empirical-only",
          "published-reference",
          "include-manual-assumptions"
        ],
        "title": "Reference Policy",
        "type": "string"
      },
      "rate_policy": {
        "enum": [
          "mission-inputs",
          "candidate-cruise-rate"
        ],
        "title": "Rate Policy",
        "type": "string"
      },
      "fuel_path_mode": {
        "enum": [
          "mission",
          "static-carried"
        ],
        "title": "Fuel Path Mode",
        "type": "string"
      },
      "occupants_include_crew": {
        "const": true,
        "title": "Occupants Include Crew",
        "type": "boolean"
      },
      "units": {
        "$ref": "#/$defs/CalculationUnits"
      },
      "load": {
        "$ref": "#/$defs/MissionSearchLoad"
      },
      "ignored_saved_fields": {
        "items": {
          "enum": [
            "type_id",
            "configuration_id",
            "tail_id",
            "occupant_seat_ids",
            "baggage_station_weights_lb",
            "fuel_states",
            "takeoff_progress"
          ],
          "type": "string"
        },
        "maxItems": 7,
        "minItems": 7,
        "title": "Ignored Saved Fields",
        "type": "array"
      },
      "items": {
        "items": {
          "$ref": "#/$defs/MissionSearchCandidate"
        },
        "maxItems": 4,
        "title": "Items",
        "type": "array"
      },
      "has_more": {
        "title": "Has More",
        "type": "boolean"
      },
      "next_cursor": {
        "anyOf": [
          {
            "$ref": "#/$defs/MissionSearchCursor"
          },
          {
            "type": "null"
          }
        ]
      },
      "coverage": {
        "$ref": "#/$defs/MissionSearchCoverage"
      }
    },
    "required": [
      "schema_version",
      "planning_only",
      "mission",
      "catalog_revision",
      "query_sha256",
      "reference_policy",
      "rate_policy",
      "fuel_path_mode",
      "occupants_include_crew",
      "units",
      "load",
      "ignored_saved_fields",
      "items",
      "has_more",
      "next_cursor",
      "coverage"
    ],
    "title": "MissionSearchPage",
    "type": "object"
  },
  "discoveryPlan": {
    "$defs": {
      "SourceDiscoveryCapability": {
        "additionalProperties": false,
        "properties": {
          "configured": {
            "title": "Configured",
            "type": "boolean"
          },
          "provider": {
            "anyOf": [
              {
                "maxLength": 80,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Provider"
          },
          "status": {
            "enum": [
              "configured",
              "unconfigured",
              "unavailable"
            ],
            "title": "Status",
            "type": "string"
          }
        },
        "required": [
          "configured",
          "provider",
          "status"
        ],
        "title": "SourceDiscoveryCapability",
        "type": "object"
      },
      "SourceDiscoveryInput": {
        "additionalProperties": false,
        "properties": {
          "type_id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Type Id",
            "type": "string"
          },
          "expected_revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 1,
            "title": "Expected Revision",
            "type": "integer"
          },
          "variant": {
            "default": "",
            "maxLength": 80,
            "title": "Variant",
            "type": "string"
          },
          "maximum": {
            "default": 5,
            "maximum": 5,
            "minimum": 1,
            "title": "Maximum",
            "type": "integer"
          }
        },
        "required": [
          "type_id",
          "expected_revision"
        ],
        "title": "SourceDiscoveryInput",
        "type": "object"
      },
      "SourceDiscoveryLimits": {
        "additionalProperties": false,
        "properties": {
          "queries": {
            "const": 4,
            "title": "Queries",
            "type": "integer"
          },
          "results_per_query": {
            "const": 20,
            "title": "Results Per Query",
            "type": "integer"
          },
          "candidates": {
            "const": 40,
            "title": "Candidates",
            "type": "integer"
          },
          "search_response_bytes": {
            "const": 1048576,
            "title": "Search Response Bytes",
            "type": "integer"
          },
          "source_requests": {
            "const": 24,
            "title": "Source Requests",
            "type": "integer"
          },
          "requests_per_host": {
            "const": 6,
            "title": "Requests Per Host",
            "type": "integer"
          },
          "candidate_attempts": {
            "const": 24,
            "title": "Candidate Attempts",
            "type": "integer"
          },
          "links_per_page": {
            "const": 4,
            "title": "Links Per Page",
            "type": "integer"
          },
          "pdf_bytes": {
            "const": 16777216,
            "title": "Pdf Bytes",
            "type": "integer"
          },
          "html_bytes": {
            "const": 1048576,
            "title": "Html Bytes",
            "type": "integer"
          },
          "source_bytes": {
            "const": 33554432,
            "title": "Source Bytes",
            "type": "integer"
          },
          "deadline_seconds": {
            "const": 180,
            "title": "Deadline Seconds",
            "type": "integer"
          },
          "host_interval_seconds": {
            "const": 1,
            "title": "Host Interval Seconds",
            "type": "integer"
          }
        },
        "required": [
          "queries",
          "results_per_query",
          "candidates",
          "search_response_bytes",
          "source_requests",
          "requests_per_host",
          "candidate_attempts",
          "links_per_page",
          "pdf_bytes",
          "html_bytes",
          "source_bytes",
          "deadline_seconds",
          "host_interval_seconds"
        ],
        "title": "SourceDiscoveryLimits",
        "type": "object"
      },
      "SourceDiscoveryType": {
        "additionalProperties": false,
        "properties": {
          "id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Id",
            "type": "string"
          },
          "kind": {
            "const": "type",
            "title": "Kind",
            "type": "string"
          },
          "revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 1,
            "title": "Revision",
            "type": "integer"
          },
          "icao": {
            "title": "Icao",
            "type": "string"
          },
          "name": {
            "anyOf": [
              {
                "maxLength": 256,
                "minLength": 1,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Name"
          }
        },
        "required": [
          "id",
          "kind",
          "revision",
          "icao",
          "name"
        ],
        "title": "SourceDiscoveryType",
        "type": "object"
      },
      "SourceQueryPlan": {
        "additionalProperties": false,
        "properties": {
          "schema_version": {
            "const": "aviation/wb-source-plan@1",
            "title": "Schema Version",
            "type": "string"
          },
          "icao": {
            "title": "Icao",
            "type": "string"
          },
          "purpose": {
            "const": "weight-balance",
            "title": "Purpose",
            "type": "string"
          },
          "maximum_installed_seats_scope": {
            "const": 8,
            "title": "Maximum Installed Seats Scope",
            "type": "integer"
          },
          "aircraft_scope_verified": {
            "const": false,
            "title": "Aircraft Scope Verified",
            "type": "boolean"
          },
          "queries": {
            "items": {
              "maxLength": 500,
              "minLength": 1,
              "type": "string"
            },
            "maxItems": 4,
            "minItems": 4,
            "title": "Queries",
            "type": "array"
          },
          "candidate_only": {
            "const": true,
            "title": "Candidate Only",
            "type": "boolean"
          },
          "automatic_numeric_promotion": {
            "const": false,
            "title": "Automatic Numeric Promotion",
            "type": "boolean"
          }
        },
        "required": [
          "schema_version",
          "icao",
          "purpose",
          "maximum_installed_seats_scope",
          "aircraft_scope_verified",
          "queries",
          "candidate_only",
          "automatic_numeric_promotion"
        ],
        "title": "SourceQueryPlan",
        "type": "object"
      }
    },
    "additionalProperties": false,
    "properties": {
      "schema_version": {
        "const": "aviation/wb-discovery-plan@1",
        "title": "Schema Version",
        "type": "string"
      },
      "input": {
        "$ref": "#/$defs/SourceDiscoveryInput"
      },
      "type": {
        "$ref": "#/$defs/SourceDiscoveryType"
      },
      "source_plan": {
        "$ref": "#/$defs/SourceQueryPlan"
      },
      "limits": {
        "$ref": "#/$defs/SourceDiscoveryLimits"
      },
      "provider": {
        "$ref": "#/$defs/SourceDiscoveryCapability"
      },
      "index_policy": {
        "const": "native-text-only-new-originals",
        "title": "Index Policy",
        "type": "string"
      },
      "automatic_model_processing": {
        "const": false,
        "title": "Automatic Model Processing",
        "type": "boolean"
      },
      "plan_sha256": {
        "pattern": "^[0-9a-f]{64}$",
        "title": "Plan Sha256",
        "type": "string"
      }
    },
    "required": [
      "schema_version",
      "input",
      "type",
      "source_plan",
      "limits",
      "provider",
      "index_policy",
      "automatic_model_processing",
      "plan_sha256"
    ],
    "title": "SourceDiscoveryPlan",
    "type": "object"
  },
  "discoveryJob": {
    "$defs": {
      "SourceCandidate": {
        "additionalProperties": false,
        "properties": {
          "url": {
            "maxLength": 4000,
            "minLength": 1,
            "pattern": "^https?://[^\\s\\x00-\\x1f\\x7f]+$",
            "title": "Url",
            "type": "string"
          },
          "title": {
            "maxLength": 500,
            "title": "Title",
            "type": "string"
          },
          "query": {
            "maxLength": 500,
            "minLength": 1,
            "title": "Query",
            "type": "string"
          },
          "provider": {
            "maxLength": 80,
            "title": "Provider",
            "type": "string"
          },
          "purpose": {
            "const": "weight-balance",
            "title": "Purpose",
            "type": "string"
          },
          "maximum_installed_seats_scope": {
            "const": 8,
            "title": "Maximum Installed Seats Scope",
            "type": "integer"
          },
          "aircraft_match": {
            "const": "unverified",
            "title": "Aircraft Match",
            "type": "string"
          }
        },
        "required": [
          "url",
          "title",
          "query",
          "provider",
          "purpose",
          "maximum_installed_seats_scope",
          "aircraft_match"
        ],
        "title": "SourceCandidate",
        "type": "object"
      },
      "SourceCoverage": {
        "additionalProperties": false,
        "properties": {
          "complete": {
            "const": false,
            "title": "Complete",
            "type": "boolean"
          },
          "scope": {
            "const": "one-bounded-type-source-search",
            "title": "Scope",
            "type": "string"
          },
          "source_request_attempts": {
            "maximum": 24,
            "minimum": 0,
            "title": "Source Request Attempts",
            "type": "integer"
          },
          "consumed_source_body_bytes": {
            "maximum": 33554432,
            "minimum": 0,
            "title": "Consumed Source Body Bytes",
            "type": "integer"
          },
          "hosts": {
            "maximum": 24,
            "minimum": 0,
            "title": "Hosts",
            "type": "integer"
          },
          "maximum_host_request_attempts": {
            "maximum": 6,
            "minimum": 0,
            "title": "Maximum Host Request Attempts",
            "type": "integer"
          },
          "bound_refusals": {
            "items": {
              "enum": [
                "clock",
                "deadline",
                "requests",
                "host-requests",
                "pacing-clock",
                "body-bytes"
              ],
              "type": "string"
            },
            "maxItems": 6,
            "title": "Bound Refusals",
            "type": "array"
          }
        },
        "required": [
          "complete",
          "scope",
          "source_request_attempts",
          "consumed_source_body_bytes",
          "hosts",
          "maximum_host_request_attempts",
          "bound_refusals"
        ],
        "title": "SourceCoverage",
        "type": "object"
      },
      "SourceDiscoveryJobRequest": {
        "additionalProperties": false,
        "properties": {
          "type_id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Type Id",
            "type": "string"
          },
          "expected_revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 1,
            "title": "Expected Revision",
            "type": "integer"
          },
          "variant": {
            "default": "",
            "maxLength": 80,
            "title": "Variant",
            "type": "string"
          },
          "maximum": {
            "default": 5,
            "maximum": 5,
            "minimum": 1,
            "title": "Maximum",
            "type": "integer"
          },
          "expected_plan_sha256": {
            "pattern": "^[0-9a-f]{64}$",
            "title": "Expected Plan Sha256",
            "type": "string"
          }
        },
        "required": [
          "type_id",
          "expected_revision",
          "expected_plan_sha256"
        ],
        "title": "SourceDiscoveryJobRequest",
        "type": "object"
      },
      "SourceDiscoveryLimits": {
        "additionalProperties": false,
        "properties": {
          "queries": {
            "const": 4,
            "title": "Queries",
            "type": "integer"
          },
          "results_per_query": {
            "const": 20,
            "title": "Results Per Query",
            "type": "integer"
          },
          "candidates": {
            "const": 40,
            "title": "Candidates",
            "type": "integer"
          },
          "search_response_bytes": {
            "const": 1048576,
            "title": "Search Response Bytes",
            "type": "integer"
          },
          "source_requests": {
            "const": 24,
            "title": "Source Requests",
            "type": "integer"
          },
          "requests_per_host": {
            "const": 6,
            "title": "Requests Per Host",
            "type": "integer"
          },
          "candidate_attempts": {
            "const": 24,
            "title": "Candidate Attempts",
            "type": "integer"
          },
          "links_per_page": {
            "const": 4,
            "title": "Links Per Page",
            "type": "integer"
          },
          "pdf_bytes": {
            "const": 16777216,
            "title": "Pdf Bytes",
            "type": "integer"
          },
          "html_bytes": {
            "const": 1048576,
            "title": "Html Bytes",
            "type": "integer"
          },
          "source_bytes": {
            "const": 33554432,
            "title": "Source Bytes",
            "type": "integer"
          },
          "deadline_seconds": {
            "const": 180,
            "title": "Deadline Seconds",
            "type": "integer"
          },
          "host_interval_seconds": {
            "const": 1,
            "title": "Host Interval Seconds",
            "type": "integer"
          }
        },
        "required": [
          "queries",
          "results_per_query",
          "candidates",
          "search_response_bytes",
          "source_requests",
          "requests_per_host",
          "candidate_attempts",
          "links_per_page",
          "pdf_bytes",
          "html_bytes",
          "source_bytes",
          "deadline_seconds",
          "host_interval_seconds"
        ],
        "title": "SourceDiscoveryLimits",
        "type": "object"
      },
      "SourceDiscoveryResult": {
        "additionalProperties": false,
        "properties": {
          "icao": {
            "title": "Icao",
            "type": "string"
          },
          "candidates": {
            "items": {
              "$ref": "#/$defs/SourceCandidate"
            },
            "maxItems": 40,
            "title": "Candidates",
            "type": "array"
          },
          "results": {
            "items": {
              "$ref": "#/$defs/SourceOutcome"
            },
            "maxItems": 24,
            "title": "Results",
            "type": "array"
          },
          "unique_originals": {
            "maximum": 5,
            "minimum": 0,
            "title": "Unique Originals",
            "type": "integer"
          },
          "batch_limit": {
            "maximum": 5,
            "minimum": 1,
            "title": "Batch Limit",
            "type": "integer"
          },
          "limit_reached": {
            "title": "Limit Reached",
            "type": "boolean"
          },
          "next_action": {
            "maxLength": 512,
            "title": "Next Action",
            "type": "string"
          },
          "candidate_attempts": {
            "maximum": 24,
            "minimum": 0,
            "title": "Candidate Attempts",
            "type": "integer"
          },
          "attempt_limit": {
            "const": 24,
            "title": "Attempt Limit",
            "type": "integer"
          },
          "attempt_limit_reached": {
            "title": "Attempt Limit Reached",
            "type": "boolean"
          },
          "plan": {
            "$ref": "#/$defs/SourceQueryPlan"
          },
          "queries_attempted": {
            "maximum": 4,
            "minimum": 0,
            "title": "Queries Attempted",
            "type": "integer"
          },
          "search_errors": {
            "items": {
              "$ref": "#/$defs/SourceQueryError"
            },
            "maxItems": 4,
            "title": "Search Errors",
            "type": "array"
          },
          "rejected_candidates": {
            "maximum": 80,
            "minimum": 0,
            "title": "Rejected Candidates",
            "type": "integer"
          },
          "coverage": {
            "$ref": "#/$defs/SourceCoverage"
          },
          "limits": {
            "$ref": "#/$defs/SourceDiscoveryLimits"
          },
          "numeric_records_created": {
            "const": 0,
            "title": "Numeric Records Created",
            "type": "integer"
          },
          "automatic_model_processing": {
            "const": false,
            "title": "Automatic Model Processing",
            "type": "boolean"
          },
          "indexing": {
            "items": {
              "$ref": "#/$defs/SourceIndexOutcome"
            },
            "maxItems": 24,
            "title": "Indexing",
            "type": "array"
          },
          "index_policy": {
            "const": "native-text-only-new-originals",
            "title": "Index Policy",
            "type": "string"
          }
        },
        "required": [
          "icao",
          "candidates",
          "results",
          "unique_originals",
          "batch_limit",
          "limit_reached",
          "next_action",
          "candidate_attempts",
          "attempt_limit",
          "attempt_limit_reached",
          "plan",
          "queries_attempted",
          "search_errors",
          "rejected_candidates",
          "coverage",
          "limits",
          "numeric_records_created",
          "automatic_model_processing",
          "indexing",
          "index_policy"
        ],
        "title": "SourceDiscoveryResult",
        "type": "object"
      },
      "SourceDiscoveryType": {
        "additionalProperties": false,
        "properties": {
          "id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Id",
            "type": "string"
          },
          "kind": {
            "const": "type",
            "title": "Kind",
            "type": "string"
          },
          "revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 1,
            "title": "Revision",
            "type": "integer"
          },
          "icao": {
            "title": "Icao",
            "type": "string"
          },
          "name": {
            "anyOf": [
              {
                "maxLength": 256,
                "minLength": 1,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Name"
          }
        },
        "required": [
          "id",
          "kind",
          "revision",
          "icao",
          "name"
        ],
        "title": "SourceDiscoveryType",
        "type": "object"
      },
      "SourceIndexOutcome": {
        "additionalProperties": false,
        "properties": {
          "document_id": {
            "pattern": "^doc_[0-9a-f]{32}$",
            "title": "Document Id",
            "type": "string"
          },
          "sha256": {
            "pattern": "^[0-9a-f]{64}$",
            "title": "Sha256",
            "type": "string"
          },
          "status": {
            "enum": [
              "stored",
              "indexed",
              "partial",
              "failed"
            ],
            "title": "Status",
            "type": "string"
          },
          "action": {
            "enum": [
              "native-indexed",
              "retained-existing",
              "duplicate-original",
              "native-index-unavailable"
            ],
            "title": "Action",
            "type": "string"
          },
          "index_identity": {
            "anyOf": [
              {
                "pattern": "^[0-9a-f]{64}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Index Identity"
          },
          "representative_document_id": {
            "anyOf": [
              {
                "pattern": "^doc_[0-9a-f]{32}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Representative Document Id"
          },
          "error": {
            "anyOf": [
              {
                "maxLength": 512,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Error"
          }
        },
        "required": [
          "document_id",
          "sha256",
          "status",
          "action",
          "index_identity",
          "representative_document_id",
          "error"
        ],
        "title": "SourceIndexOutcome",
        "type": "object"
      },
      "SourceOutcome": {
        "additionalProperties": false,
        "properties": {
          "url": {
            "anyOf": [
              {
                "maxLength": 4000,
                "minLength": 1,
                "pattern": "^https?://[^\\s\\x00-\\x1f\\x7f]+$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Url"
          },
          "document_id": {
            "anyOf": [
              {
                "pattern": "^doc_[0-9a-f]{32}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Document Id"
          },
          "sha256": {
            "anyOf": [
              {
                "pattern": "^[0-9a-f]{64}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Sha256"
          },
          "status": {
            "enum": [
              "stored",
              "indexed",
              "partial",
              "failed",
              "page",
              "not_pdf",
              "rejected-url"
            ],
            "title": "Status",
            "type": "string"
          },
          "pdf_links": {
            "anyOf": [
              {
                "maximum": 1000000,
                "minimum": 0,
                "type": "integer"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Pdf Links"
          },
          "error": {
            "anyOf": [
              {
                "maxLength": 512,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Error"
          }
        },
        "required": [
          "status"
        ],
        "title": "SourceOutcome",
        "type": "object"
      },
      "SourceQueryError": {
        "additionalProperties": false,
        "properties": {
          "query": {
            "maxLength": 500,
            "minLength": 1,
            "title": "Query",
            "type": "string"
          },
          "error": {
            "maxLength": 128,
            "title": "Error",
            "type": "string"
          }
        },
        "required": [
          "query",
          "error"
        ],
        "title": "SourceQueryError",
        "type": "object"
      },
      "SourceQueryPlan": {
        "additionalProperties": false,
        "properties": {
          "schema_version": {
            "const": "aviation/wb-source-plan@1",
            "title": "Schema Version",
            "type": "string"
          },
          "icao": {
            "title": "Icao",
            "type": "string"
          },
          "purpose": {
            "const": "weight-balance",
            "title": "Purpose",
            "type": "string"
          },
          "maximum_installed_seats_scope": {
            "const": 8,
            "title": "Maximum Installed Seats Scope",
            "type": "integer"
          },
          "aircraft_scope_verified": {
            "const": false,
            "title": "Aircraft Scope Verified",
            "type": "boolean"
          },
          "queries": {
            "items": {
              "maxLength": 500,
              "minLength": 1,
              "type": "string"
            },
            "maxItems": 4,
            "minItems": 4,
            "title": "Queries",
            "type": "array"
          },
          "candidate_only": {
            "const": true,
            "title": "Candidate Only",
            "type": "boolean"
          },
          "automatic_numeric_promotion": {
            "const": false,
            "title": "Automatic Numeric Promotion",
            "type": "boolean"
          }
        },
        "required": [
          "schema_version",
          "icao",
          "purpose",
          "maximum_installed_seats_scope",
          "aircraft_scope_verified",
          "queries",
          "candidate_only",
          "automatic_numeric_promotion"
        ],
        "title": "SourceQueryPlan",
        "type": "object"
      }
    },
    "additionalProperties": false,
    "properties": {
      "id": {
        "pattern": "^job_[0-9a-f]{32}$",
        "title": "Id",
        "type": "string"
      },
      "kind": {
        "const": "wb_discover",
        "title": "Kind",
        "type": "string"
      },
      "state": {
        "enum": [
          "queued",
          "running",
          "completed",
          "failed"
        ],
        "title": "State",
        "type": "string"
      },
      "error": {
        "anyOf": [
          {
            "maxLength": 512,
            "type": "string"
          },
          {
            "type": "null"
          }
        ],
        "title": "Error"
      },
      "created_at": {
        "format": "date-time",
        "maxLength": 64,
        "minLength": 20,
        "title": "Created At",
        "type": "string"
      },
      "updated_at": {
        "format": "date-time",
        "maxLength": 64,
        "minLength": 20,
        "title": "Updated At",
        "type": "string"
      },
      "request": {
        "$ref": "#/$defs/SourceDiscoveryJobRequest"
      },
      "type": {
        "$ref": "#/$defs/SourceDiscoveryType"
      },
      "has_result": {
        "title": "Has Result",
        "type": "boolean"
      },
      "result": {
        "anyOf": [
          {
            "$ref": "#/$defs/SourceDiscoveryResult"
          },
          {
            "type": "null"
          }
        ]
      }
    },
    "required": [
      "id",
      "kind",
      "state",
      "error",
      "created_at",
      "updated_at",
      "request",
      "type",
      "has_result",
      "result"
    ],
    "title": "SourceDiscoveryJob",
    "type": "object"
  },
  "discoveryPage": {
    "$defs": {
      "SourceDiscoveryJobRequest": {
        "additionalProperties": false,
        "properties": {
          "type_id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Type Id",
            "type": "string"
          },
          "expected_revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 1,
            "title": "Expected Revision",
            "type": "integer"
          },
          "variant": {
            "default": "",
            "maxLength": 80,
            "title": "Variant",
            "type": "string"
          },
          "maximum": {
            "default": 5,
            "maximum": 5,
            "minimum": 1,
            "title": "Maximum",
            "type": "integer"
          },
          "expected_plan_sha256": {
            "pattern": "^[0-9a-f]{64}$",
            "title": "Expected Plan Sha256",
            "type": "string"
          }
        },
        "required": [
          "type_id",
          "expected_revision",
          "expected_plan_sha256"
        ],
        "title": "SourceDiscoveryJobRequest",
        "type": "object"
      },
      "SourceDiscoveryJobSummary": {
        "additionalProperties": false,
        "properties": {
          "id": {
            "pattern": "^job_[0-9a-f]{32}$",
            "title": "Id",
            "type": "string"
          },
          "kind": {
            "const": "wb_discover",
            "title": "Kind",
            "type": "string"
          },
          "state": {
            "enum": [
              "queued",
              "running",
              "completed",
              "failed"
            ],
            "title": "State",
            "type": "string"
          },
          "error": {
            "anyOf": [
              {
                "maxLength": 512,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Error"
          },
          "created_at": {
            "format": "date-time",
            "maxLength": 64,
            "minLength": 20,
            "title": "Created At",
            "type": "string"
          },
          "updated_at": {
            "format": "date-time",
            "maxLength": 64,
            "minLength": 20,
            "title": "Updated At",
            "type": "string"
          },
          "request": {
            "$ref": "#/$defs/SourceDiscoveryJobRequest"
          },
          "type": {
            "$ref": "#/$defs/SourceDiscoveryType"
          },
          "has_result": {
            "title": "Has Result",
            "type": "boolean"
          }
        },
        "required": [
          "id",
          "kind",
          "state",
          "error",
          "created_at",
          "updated_at",
          "request",
          "type",
          "has_result"
        ],
        "title": "SourceDiscoveryJobSummary",
        "type": "object"
      },
      "SourceDiscoveryType": {
        "additionalProperties": false,
        "properties": {
          "id": {
            "pattern": "^wb_[0-9a-f]{32}$",
            "title": "Id",
            "type": "string"
          },
          "kind": {
            "const": "type",
            "title": "Kind",
            "type": "string"
          },
          "revision": {
            "maximum": Number("9223372036854775807"),
            "minimum": 1,
            "title": "Revision",
            "type": "integer"
          },
          "icao": {
            "title": "Icao",
            "type": "string"
          },
          "name": {
            "anyOf": [
              {
                "maxLength": 256,
                "minLength": 1,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Name"
          }
        },
        "required": [
          "id",
          "kind",
          "revision",
          "icao",
          "name"
        ],
        "title": "SourceDiscoveryType",
        "type": "object"
      }
    },
    "additionalProperties": false,
    "properties": {
      "scope": {
        "const": "weight-balance-discovery-jobs",
        "title": "Scope",
        "type": "string"
      },
      "items": {
        "items": {
          "$ref": "#/$defs/SourceDiscoveryJobSummary"
        },
        "maxItems": 20,
        "title": "Items",
        "type": "array"
      },
      "next_offset": {
        "anyOf": [
          {
            "maximum": 1000020,
            "minimum": 0,
            "type": "integer"
          },
          {
            "type": "null"
          }
        ],
        "title": "Next Offset"
      }
    },
    "required": [
      "scope",
      "items",
      "next_offset"
    ],
    "title": "SourceDiscoveryJobPage",
    "type": "object"
  }
};
export default schemas;
