/** Derived JSON-compatible data; preserve its owning schema or captured HTTP fixture. */
const data = {
  "admitted": {
    "schema_version": "aviation/wb-calculation@1",
    "mission": {
      "id": "wb_f62f09fef3b548f9b063d3472ae0f2cd",
      "kind": "mission",
      "revision": 2
    },
    "aircraft": {
      "type_id": "wb_74609441cc714e47acb14e0a498f6fae",
      "icao": "Z8LD",
      "configuration_id": "wb_10309a5d4109460e943b7f3f266840f0",
      "configuration_revision": 3,
      "configuration_name": "Owned synthetic two-place",
      "seat_count": 2,
      "tail_id": "wb_ec406112ae4c40f49ac6fa83c45b0fc0",
      "registration": "OWN-780"
    },
    "bindings": [
      {
        "id": "wb_f62f09fef3b548f9b063d3472ae0f2cd",
        "kind": "mission",
        "revision": 2
      },
      {
        "id": "wb_ec406112ae4c40f49ac6fa83c45b0fc0",
        "kind": "tail",
        "revision": 5
      },
      {
        "id": "wb_10309a5d4109460e943b7f3f266840f0",
        "kind": "configuration",
        "revision": 3
      },
      {
        "id": "wb_74609441cc714e47acb14e0a498f6fae",
        "kind": "type",
        "revision": 1
      },
      {
        "id": "wb_2c320ac5ef48460f97728a8cd6444334",
        "kind": "empty_record",
        "revision": 3
      }
    ],
    "catalog_revision": 16,
    "context_origin": "saved-mission",
    "source_target": null,
    "calculation_mode": "flight",
    "fuel_path_mode": "mission",
    "total_occupants": 2,
    "occupants_include_crew": true,
    "units": {
      "mass": "lb",
      "arm": "in",
      "moment": "lb-in",
      "fuel": "US-gal",
      "fuel_rate": "US-gal/h"
    },
    "status": "within-supplied-limits",
    "data_basis": "tail-record",
    "source_admission": "admitted",
    "flight_eligibility": "eligible-tail-data",
    "tail_source_qualification": {
      "status": "admitted",
      "missing": [],
      "records": [
        {
          "id": "wb_10309a5d4109460e943b7f3f266840f0",
          "kind": "configuration",
          "revision": 3,
          "receipt": "ee471b01eb44ec05acc1d162e988e3f7de1f1e04c36d6ea7b71fca51c9ff5434"
        },
        {
          "id": "wb_ec406112ae4c40f49ac6fa83c45b0fc0",
          "kind": "tail",
          "revision": 5,
          "receipt": "e0839108750e5bbf9542e5a9132070478d587b0590bec6201fe14a97ce5c1603"
        },
        {
          "id": "wb_2c320ac5ef48460f97728a8cd6444334",
          "kind": "empty_record",
          "revision": 3,
          "receipt": "b9d312c9134e0b8a85ecbcba31bf4cb39e3b691a200036ce62e477acf6dea2ab"
        }
      ],
      "sources": [
        {
          "record_id": "wb_10309a5d4109460e943b7f3f266840f0",
          "source_id": "wb_a46117cea59149f99bdd0e2afe2c0cd1",
          "source_revision": 2,
          "fingerprint": "002d66c16d850b303b1fbc28975d80a6d4ac3d99f822506d0173e7733bb9e7fb"
        },
        {
          "record_id": "wb_2c320ac5ef48460f97728a8cd6444334",
          "source_id": "wb_a46117cea59149f99bdd0e2afe2c0cd1",
          "source_revision": 2,
          "fingerprint": "002d66c16d850b303b1fbc28975d80a6d4ac3d99f822506d0173e7733bb9e7fb"
        }
      ],
      "fingerprint": "cfeb011a7e5479cc06bfec0513382d68078d98e438ce6498a7f6a6fd0f43c6b6",
      "flight_approval": false,
      "independent_value_verification": false
    },
    "estimate_basis": null,
    "cohort_summary": null,
    "coverage": {
      "scope": "one-saved-mission-and-selected-aircraft-context",
      "complete": true,
      "entered_fuel_path": true,
      "evaluated_fuel_paths": 1,
      "evaluated_assignments": 1,
      "examined_seat_nodes": 0,
      "payload_work": 0,
      "fuel_proposals": null,
      "limits": {
        "fuel_plans": 8,
        "fuel_nodes": 256,
        "fuel_work": 200000,
        "evaluations": 32,
        "seat_nodes": 20000,
        "payload_nodes": 256,
        "payload_work": 200000
      }
    },
    "assumptions": [],
    "fuel": {
      "schema_version": "aviation/wb-mission-fuel@1",
      "planning_only": true,
      "status": "calculated",
      "catalog_revision": 16,
      "mission": {
        "id": "wb_f62f09fef3b548f9b063d3472ae0f2cd",
        "revision": 2,
        "kind": "mission"
      },
      "context": [
        {
          "id": "wb_ec406112ae4c40f49ac6fa83c45b0fc0",
          "revision": 5,
          "kind": "tail"
        },
        {
          "id": "wb_10309a5d4109460e943b7f3f266840f0",
          "revision": 3,
          "kind": "configuration"
        },
        {
          "id": "wb_74609441cc714e47acb14e0a498f6fae",
          "revision": 1,
          "kind": "type"
        }
      ],
      "selected_rate": null,
      "reserve_rate": null,
      "fuel": {
        "rampGallons": 20.0,
        "takeoffGallons": 18.0,
        "landingGallons": 10.0,
        "totalBurnGallons": 10.0,
        "taxiGallons": 2.0,
        "climbGallons": null,
        "cruiseGallons": null,
        "reserveGallons": null
      },
      "missing": [],
      "warnings": [
        "Fuel remaining after an explicit trip burn is not a declared reserve calculation."
      ],
      "unused_fields": []
    },
    "envelope": [
      {
        "weight": 1000.0,
        "forward": 0.0,
        "aft": 30.0
      },
      {
        "weight": 3000.0,
        "forward": 0.0,
        "aft": 30.0
      }
    ],
    "result_role": "witness",
    "result": {
      "withinLimits": true,
      "zeroFuel": {
        "weight": 1380.0,
        "moment": 10600.0,
        "cg": 7.681159420289855
      },
      "knots": [
        {
          "progress": 0.0,
          "weight": 1500.0,
          "moment": 13000.0
        },
        {
          "progress": 0.25,
          "weight": 1488.0,
          "moment": 12760.0
        },
        {
          "progress": 1.0,
          "weight": 1440.0,
          "moment": 11800.0
        }
      ],
      "envelope": {
        "withinEnvelope": true,
        "checks": [
          {
            "progress": 0.0,
            "weight": 1500.0,
            "moment": 13000.0,
            "cg": 8.666666666666666,
            "limits": {
              "forward": 0.0,
              "aft": 30.0
            },
            "withinEnvelope": true
          },
          {
            "progress": 0.25,
            "weight": 1488.0,
            "moment": 12760.0,
            "cg": 8.575268817204302,
            "limits": {
              "forward": 0.0,
              "aft": 30.0
            },
            "withinEnvelope": true
          },
          {
            "progress": 1.0,
            "weight": 1440.0,
            "moment": 11800.0,
            "cg": 8.194444444444445,
            "limits": {
              "forward": 0.0,
              "aft": 30.0
            },
            "withinEnvelope": true
          }
        ]
      },
      "phaseConditions": [
        {
          "weight": 1500.0,
          "maximum": 3000.0,
          "margin": 1500.0,
          "notApplicable": null,
          "withinLimit": true,
          "phase": "ramp",
          "moment": 13000.0,
          "cg": 8.666666666666666
        },
        {
          "weight": 1488.0,
          "maximum": 3000.0,
          "margin": 1512.0,
          "notApplicable": null,
          "withinLimit": true,
          "phase": "takeoff",
          "moment": 12760.0,
          "cg": 8.575268817204302
        },
        {
          "weight": 1440.0,
          "maximum": 3000.0,
          "margin": 1560.0,
          "notApplicable": null,
          "withinLimit": true,
          "phase": "landing",
          "moment": 11800.0,
          "cg": 8.194444444444445
        },
        {
          "weight": 1380.0,
          "maximum": null,
          "margin": null,
          "notApplicable": "No separate zero-fuel maximum in this synthetic fixture",
          "withinLimit": true,
          "phase": "zeroFuel",
          "moment": 10600.0,
          "cg": 7.681159420289855
        }
      ],
      "stationMargins": [
        {
          "weight": 360.0,
          "maximum": 500.0,
          "margin": 140.0,
          "notApplicable": null,
          "withinLimit": true,
          "id": "front"
        },
        {
          "weight": 20.0,
          "maximum": 100.0,
          "margin": 80.0,
          "notApplicable": null,
          "withinLimit": true,
          "id": "bags"
        }
      ],
      "groupMargins": [
        {
          "weight": 20.0,
          "maximum": 100.0,
          "margin": 80.0,
          "notApplicable": null,
          "withinLimit": true,
          "id": "bag-group"
        }
      ],
      "fuelRuleMargins": [
        {
          "id": "equal",
          "progress": 0.0,
          "maximum": 0.0,
          "imbalance": 0.0,
          "margin": 0.0,
          "withinLimit": true
        },
        {
          "id": "equal",
          "progress": 0.25,
          "maximum": 0.0,
          "imbalance": 0.0,
          "margin": 0.0,
          "withinLimit": true
        },
        {
          "id": "equal",
          "progress": 1.0,
          "maximum": 0.0,
          "imbalance": 0.0,
          "margin": 0.0,
          "withinLimit": true
        }
      ]
    },
    "allocation": {
      "origin": "saved",
      "fuel_origin": "saved",
      "mission_patch": {
        "occupant_seat_ids": [
          "pilot",
          "pax"
        ],
        "baggage_station_weights_lb": {
          "bags": 20.0
        },
        "fuel_states": [
          {
            "progress": 0.0,
            "tank_gallons": {
              "left": 10.0,
              "right": 10.0
            }
          },
          {
            "progress": 0.25,
            "tank_gallons": {
              "left": 9.0,
              "right": 9.0
            }
          },
          {
            "progress": 1.0,
            "tank_gallons": {
              "left": 5.0,
              "right": 5.0
            }
          }
        ],
        "takeoff_progress": 0.25
      }
    },
    "missing": [],
    "violations": []
  },
  "static": {
    "schema_version": "aviation/wb-calculation@1",
    "mission": {
      "id": "wb_f62f09fef3b548f9b063d3472ae0f2cd",
      "kind": "mission",
      "revision": 2
    },
    "aircraft": {
      "type_id": "wb_74609441cc714e47acb14e0a498f6fae",
      "icao": "Z8LD",
      "configuration_id": "wb_10309a5d4109460e943b7f3f266840f0",
      "configuration_revision": 3,
      "configuration_name": "Owned synthetic two-place",
      "seat_count": 2,
      "tail_id": "wb_ec406112ae4c40f49ac6fa83c45b0fc0",
      "registration": "OWN-780"
    },
    "bindings": [
      {
        "id": "wb_f62f09fef3b548f9b063d3472ae0f2cd",
        "kind": "mission",
        "revision": 2
      },
      {
        "id": "wb_ec406112ae4c40f49ac6fa83c45b0fc0",
        "kind": "tail",
        "revision": 5
      },
      {
        "id": "wb_10309a5d4109460e943b7f3f266840f0",
        "kind": "configuration",
        "revision": 3
      },
      {
        "id": "wb_74609441cc714e47acb14e0a498f6fae",
        "kind": "type",
        "revision": 1
      },
      {
        "id": "wb_2c320ac5ef48460f97728a8cd6444334",
        "kind": "empty_record",
        "revision": 3
      }
    ],
    "catalog_revision": 16,
    "context_origin": "saved-mission",
    "source_target": null,
    "calculation_mode": "flight",
    "fuel_path_mode": "static-carried",
    "total_occupants": 2,
    "occupants_include_crew": true,
    "units": {
      "mass": "lb",
      "arm": "in",
      "moment": "lb-in",
      "fuel": "US-gal",
      "fuel_rate": "US-gal/h"
    },
    "status": "insufficient-data",
    "data_basis": "tail-record",
    "source_admission": "admitted",
    "flight_eligibility": "ineligible-loading",
    "tail_source_qualification": {
      "status": "admitted",
      "missing": [],
      "records": [
        {
          "id": "wb_10309a5d4109460e943b7f3f266840f0",
          "kind": "configuration",
          "revision": 3,
          "receipt": "ee471b01eb44ec05acc1d162e988e3f7de1f1e04c36d6ea7b71fca51c9ff5434"
        },
        {
          "id": "wb_ec406112ae4c40f49ac6fa83c45b0fc0",
          "kind": "tail",
          "revision": 5,
          "receipt": "e0839108750e5bbf9542e5a9132070478d587b0590bec6201fe14a97ce5c1603"
        },
        {
          "id": "wb_2c320ac5ef48460f97728a8cd6444334",
          "kind": "empty_record",
          "revision": 3,
          "receipt": "b9d312c9134e0b8a85ecbcba31bf4cb39e3b691a200036ce62e477acf6dea2ab"
        }
      ],
      "sources": [
        {
          "record_id": "wb_10309a5d4109460e943b7f3f266840f0",
          "source_id": "wb_a46117cea59149f99bdd0e2afe2c0cd1",
          "source_revision": 2,
          "fingerprint": "002d66c16d850b303b1fbc28975d80a6d4ac3d99f822506d0173e7733bb9e7fb"
        },
        {
          "record_id": "wb_2c320ac5ef48460f97728a8cd6444334",
          "source_id": "wb_a46117cea59149f99bdd0e2afe2c0cd1",
          "source_revision": 2,
          "fingerprint": "002d66c16d850b303b1fbc28975d80a6d4ac3d99f822506d0173e7733bb9e7fb"
        }
      ],
      "fingerprint": "cfeb011a7e5479cc06bfec0513382d68078d98e438ce6498a7f6a6fd0f43c6b6",
      "flight_approval": false,
      "independent_value_verification": false
    },
    "estimate_basis": null,
    "cohort_summary": null,
    "coverage": {
      "scope": "one-saved-mission-and-selected-aircraft-context",
      "complete": false,
      "entered_fuel_path": true,
      "evaluated_fuel_paths": 0,
      "evaluated_assignments": 0,
      "examined_seat_nodes": 0,
      "payload_work": 0,
      "fuel_proposals": null,
      "limits": {
        "fuel_plans": 8,
        "fuel_nodes": 256,
        "fuel_work": 200000,
        "evaluations": 32,
        "seat_nodes": 20000,
        "payload_nodes": 256,
        "payload_work": 200000
      }
    },
    "assumptions": [],
    "fuel": null,
    "envelope": [],
    "result_role": null,
    "result": null,
    "allocation": null,
    "missing": [
      "mission-fuel-path-required-for-flight"
    ],
    "violations": []
  },
  "loadingMissing": {
    "schema_version": "aviation/wb-calculation@1",
    "mission": {
      "id": "wb_f62f09fef3b548f9b063d3472ae0f2cd",
      "kind": "mission",
      "revision": 3
    },
    "aircraft": {
      "type_id": "wb_74609441cc714e47acb14e0a498f6fae",
      "icao": "Z8LD",
      "configuration_id": "wb_10309a5d4109460e943b7f3f266840f0",
      "configuration_revision": 3,
      "configuration_name": "Owned synthetic two-place",
      "seat_count": 2,
      "tail_id": "wb_ec406112ae4c40f49ac6fa83c45b0fc0",
      "registration": "OWN-780"
    },
    "bindings": [
      {
        "id": "wb_f62f09fef3b548f9b063d3472ae0f2cd",
        "kind": "mission",
        "revision": 3
      },
      {
        "id": "wb_ec406112ae4c40f49ac6fa83c45b0fc0",
        "kind": "tail",
        "revision": 5
      },
      {
        "id": "wb_10309a5d4109460e943b7f3f266840f0",
        "kind": "configuration",
        "revision": 3
      },
      {
        "id": "wb_74609441cc714e47acb14e0a498f6fae",
        "kind": "type",
        "revision": 1
      },
      {
        "id": "wb_2c320ac5ef48460f97728a8cd6444334",
        "kind": "empty_record",
        "revision": 3
      }
    ],
    "catalog_revision": 17,
    "context_origin": "saved-mission",
    "source_target": null,
    "calculation_mode": "flight",
    "fuel_path_mode": "mission",
    "total_occupants": 2,
    "occupants_include_crew": true,
    "units": {
      "mass": "lb",
      "arm": "in",
      "moment": "lb-in",
      "fuel": "US-gal",
      "fuel_rate": "US-gal/h"
    },
    "status": "insufficient-data",
    "data_basis": "tail-record",
    "source_admission": "admitted",
    "flight_eligibility": "ineligible-loading",
    "tail_source_qualification": {
      "status": "admitted",
      "missing": [],
      "records": [
        {
          "id": "wb_10309a5d4109460e943b7f3f266840f0",
          "kind": "configuration",
          "revision": 3,
          "receipt": "ee471b01eb44ec05acc1d162e988e3f7de1f1e04c36d6ea7b71fca51c9ff5434"
        },
        {
          "id": "wb_ec406112ae4c40f49ac6fa83c45b0fc0",
          "kind": "tail",
          "revision": 5,
          "receipt": "e0839108750e5bbf9542e5a9132070478d587b0590bec6201fe14a97ce5c1603"
        },
        {
          "id": "wb_2c320ac5ef48460f97728a8cd6444334",
          "kind": "empty_record",
          "revision": 3,
          "receipt": "b9d312c9134e0b8a85ecbcba31bf4cb39e3b691a200036ce62e477acf6dea2ab"
        }
      ],
      "sources": [
        {
          "record_id": "wb_10309a5d4109460e943b7f3f266840f0",
          "source_id": "wb_a46117cea59149f99bdd0e2afe2c0cd1",
          "source_revision": 2,
          "fingerprint": "002d66c16d850b303b1fbc28975d80a6d4ac3d99f822506d0173e7733bb9e7fb"
        },
        {
          "record_id": "wb_2c320ac5ef48460f97728a8cd6444334",
          "source_id": "wb_a46117cea59149f99bdd0e2afe2c0cd1",
          "source_revision": 2,
          "fingerprint": "002d66c16d850b303b1fbc28975d80a6d4ac3d99f822506d0173e7733bb9e7fb"
        }
      ],
      "fingerprint": "784a1dfed9be5243221ed80dce93964efd00a826778cfaf1e6ba7dcde589b869",
      "flight_approval": false,
      "independent_value_verification": false
    },
    "estimate_basis": null,
    "cohort_summary": null,
    "coverage": {
      "scope": "one-saved-mission-and-selected-aircraft-context",
      "complete": false,
      "entered_fuel_path": true,
      "evaluated_fuel_paths": 1,
      "evaluated_assignments": 0,
      "examined_seat_nodes": 0,
      "payload_work": 0,
      "fuel_proposals": null,
      "limits": {
        "fuel_plans": 8,
        "fuel_nodes": 256,
        "fuel_work": 200000,
        "evaluations": 32,
        "seat_nodes": 20000,
        "payload_nodes": 256,
        "payload_work": 200000
      }
    },
    "assumptions": [],
    "fuel": {
      "schema_version": "aviation/wb-mission-fuel@1",
      "planning_only": true,
      "status": "calculated",
      "catalog_revision": 17,
      "mission": {
        "id": "wb_f62f09fef3b548f9b063d3472ae0f2cd",
        "revision": 3,
        "kind": "mission"
      },
      "context": [
        {
          "id": "wb_ec406112ae4c40f49ac6fa83c45b0fc0",
          "revision": 5,
          "kind": "tail"
        },
        {
          "id": "wb_10309a5d4109460e943b7f3f266840f0",
          "revision": 3,
          "kind": "configuration"
        },
        {
          "id": "wb_74609441cc714e47acb14e0a498f6fae",
          "revision": 1,
          "kind": "type"
        }
      ],
      "selected_rate": null,
      "reserve_rate": null,
      "fuel": {
        "rampGallons": 20.0,
        "takeoffGallons": 18.0,
        "landingGallons": 10.0,
        "totalBurnGallons": 10.0,
        "taxiGallons": 2.0,
        "climbGallons": null,
        "cruiseGallons": null,
        "reserveGallons": null
      },
      "missing": [],
      "warnings": [
        "Fuel remaining after an explicit trip burn is not a declared reserve calculation."
      ],
      "unused_fields": []
    },
    "envelope": [],
    "result_role": null,
    "result": null,
    "allocation": null,
    "missing": [
      "explicit-occupant-seats-for-flight"
    ],
    "violations": []
  },
  "refused": {
    "schema_version": "aviation/wb-calculation@1",
    "mission": {
      "id": "wb_f62f09fef3b548f9b063d3472ae0f2cd",
      "kind": "mission",
      "revision": 4
    },
    "aircraft": {
      "type_id": "wb_74609441cc714e47acb14e0a498f6fae",
      "icao": "Z8LD",
      "configuration_id": "wb_10309a5d4109460e943b7f3f266840f0",
      "configuration_revision": 3,
      "configuration_name": "Owned synthetic two-place",
      "seat_count": 2,
      "tail_id": "wb_ec406112ae4c40f49ac6fa83c45b0fc0",
      "registration": "OWN-780"
    },
    "bindings": [
      {
        "id": "wb_f62f09fef3b548f9b063d3472ae0f2cd",
        "kind": "mission",
        "revision": 4
      },
      {
        "id": "wb_ec406112ae4c40f49ac6fa83c45b0fc0",
        "kind": "tail",
        "revision": 5
      },
      {
        "id": "wb_10309a5d4109460e943b7f3f266840f0",
        "kind": "configuration",
        "revision": 3
      },
      {
        "id": "wb_74609441cc714e47acb14e0a498f6fae",
        "kind": "type",
        "revision": 1
      },
      {
        "id": "wb_2c320ac5ef48460f97728a8cd6444334",
        "kind": "empty_record",
        "revision": 3
      }
    ],
    "catalog_revision": 18,
    "context_origin": "saved-mission",
    "source_target": null,
    "calculation_mode": "flight",
    "fuel_path_mode": "mission",
    "total_occupants": 2,
    "occupants_include_crew": true,
    "units": {
      "mass": "lb",
      "arm": "in",
      "moment": "lb-in",
      "fuel": "US-gal",
      "fuel_rate": "US-gal/h"
    },
    "status": "insufficient-data",
    "data_basis": "tail-record",
    "source_admission": "refused",
    "flight_eligibility": "ineligible-source-data",
    "tail_source_qualification": {
      "status": "refused",
      "missing": [
        "source:configuration:wb_a46117cea59149f99bdd0e2afe2c0cd1:source-integrity-or-availability-refused",
        "source:empty_record:wb_a46117cea59149f99bdd0e2afe2c0cd1:source-integrity-or-availability-refused"
      ],
      "records": [],
      "sources": [],
      "fingerprint": null,
      "flight_approval": false,
      "independent_value_verification": false
    },
    "estimate_basis": null,
    "cohort_summary": null,
    "coverage": {
      "scope": "one-saved-mission-and-selected-aircraft-context",
      "complete": false,
      "entered_fuel_path": true,
      "evaluated_fuel_paths": 0,
      "evaluated_assignments": 0,
      "examined_seat_nodes": 0,
      "payload_work": 0,
      "fuel_proposals": null,
      "limits": {
        "fuel_plans": 8,
        "fuel_nodes": 256,
        "fuel_work": 200000,
        "evaluations": 32,
        "seat_nodes": 20000,
        "payload_nodes": 256,
        "payload_work": 200000
      }
    },
    "assumptions": [],
    "fuel": null,
    "envelope": [],
    "result_role": null,
    "result": null,
    "allocation": null,
    "missing": [
      "source:configuration:wb_a46117cea59149f99bdd0e2afe2c0cd1:source-integrity-or-availability-refused",
      "source:empty_record:wb_a46117cea59149f99bdd0e2afe2c0cd1:source-integrity-or-availability-refused"
    ],
    "violations": []
  }
};
export default data;
