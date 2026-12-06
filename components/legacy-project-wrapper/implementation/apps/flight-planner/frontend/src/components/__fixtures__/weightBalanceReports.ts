/** Derived JSON-compatible data; preserve its owning schema or captured HTTP fixture. */
const data = {
  "record": {
    "id": "wb_d492207b4b5448448015bde7bf42b2c0",
    "revision": 1,
    "created_at": "2026-12-06T14:03:25.548231+00:00",
    "updated_at": "2026-12-06T14:03:25.548231+00:00",
    "review_status": "none",
    "kind": "mission",
    "data": {
      "notes": "",
      "source_ids": [],
      "state": "draft",
      "review": null,
      "fuel_burn_gph": null,
      "fuel_burn_phase": "unspecified",
      "fuel_burn_conditions": null,
      "fuel_burn_source_id": null,
      "name": "Owned calculator load",
      "type_id": null,
      "configuration_id": null,
      "tail_id": "wb_ac14a16f4ccc4f64959e85172dfbbfbe",
      "calculation_mode": "planning",
      "occupants": 2,
      "occupant_weight_mode": "assumed-average",
      "assumed_occupant_weight_lb": 180.0,
      "occupant_weights_lb": [],
      "occupant_seat_ids": [
        "pilot",
        "pax"
      ],
      "baggage_weight_lb": 20.0,
      "baggage_station_weights_lb": {
        "bags": 20.0
      },
      "fuel_input_mode": "explicit-gallons",
      "fuel_gallons": 20.0,
      "duration_hours": null,
      "planned_burn_gallons": 10.0,
      "taxi_fuel_gallons": 2.0,
      "climb_fuel_gallons": 0.0,
      "reserve_minutes": 0.0,
      "reserve_rate_mode": "unknown",
      "reserve_fuel_burn_gph": null,
      "reserve_fuel_burn_conditions": null,
      "reserve_fuel_burn_source_id": null,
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
    },
    "catalog_revision": 6,
    "review_candidate": {
      "subject_sha256": "2359bd09bd32955cb9b5764e24bb2bed2d1ec808a7cb31a7a51c5181915a73e1",
      "references": [
        {
          "id": "wb_ac14a16f4ccc4f64959e85172dfbbfbe",
          "kind": "tail",
          "revision": 2,
          "subject_sha256": "2b1a7735b75be648a216e15c7ce283869409340e9ec43ded504401ed0919e4a5"
        }
      ]
    }
  },
  "actual": {
    "schema_version": "aviation/wb-calculation@1",
    "mission": {
      "id": "wb_d492207b4b5448448015bde7bf42b2c0",
      "kind": "mission",
      "revision": 1
    },
    "aircraft": {
      "type_id": "wb_537835417b20417897130ce1627c1111",
      "icao": "Z8CL",
      "configuration_id": "wb_b928575a0c344b1f92245d90decc6b01",
      "configuration_revision": 1,
      "configuration_name": "Owned calculator two-place",
      "seat_count": 2,
      "tail_id": "wb_ac14a16f4ccc4f64959e85172dfbbfbe",
      "registration": "OWN-CALC"
    },
    "bindings": [
      {
        "id": "wb_d492207b4b5448448015bde7bf42b2c0",
        "kind": "mission",
        "revision": 1
      },
      {
        "id": "wb_ac14a16f4ccc4f64959e85172dfbbfbe",
        "kind": "tail",
        "revision": 2
      },
      {
        "id": "wb_b928575a0c344b1f92245d90decc6b01",
        "kind": "configuration",
        "revision": 1
      },
      {
        "id": "wb_537835417b20417897130ce1627c1111",
        "kind": "type",
        "revision": 1
      },
      {
        "id": "wb_e8ce31b942f5402787e79ca211fc59c0",
        "kind": "empty_record",
        "revision": 1
      }
    ],
    "catalog_revision": 6,
    "context_origin": "saved-mission",
    "source_target": null,
    "calculation_mode": "planning",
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
    "source_admission": "not-evaluated",
    "flight_eligibility": "not-evaluated",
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
    "assumptions": [
      {
        "kind": "occupant-average",
        "weight_lb": 180.0,
        "occupants": 2,
        "includes_pilot_and_crew": true
      }
    ],
    "fuel": {
      "schema_version": "aviation/wb-mission-fuel@1",
      "planning_only": true,
      "status": "calculated",
      "catalog_revision": 6,
      "mission": {
        "id": "wb_d492207b4b5448448015bde7bf42b2c0",
        "revision": 1,
        "kind": "mission"
      },
      "context": [
        {
          "id": "wb_ac14a16f4ccc4f64959e85172dfbbfbe",
          "revision": 2,
          "kind": "tail"
        },
        {
          "id": "wb_b928575a0c344b1f92245d90decc6b01",
          "revision": 1,
          "kind": "configuration"
        },
        {
          "id": "wb_537835417b20417897130ce1627c1111",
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
          "notApplicable": "No separate zero-fuel limit in this synthetic fixture",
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
          "id": "bags-group"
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
  "search": {
    "schema_version": "aviation/wb-mission-search@1",
    "planning_only": true,
    "mission": {
      "id": "wb_d492207b4b5448448015bde7bf42b2c0",
      "kind": "mission",
      "revision": 1
    },
    "catalog_revision": 6,
    "query_sha256": "639de9108617a6f3e996d802371a2b65cceef37a8ce639c6359cc318a20ff6cd",
    "reference_policy": "published-reference",
    "rate_policy": "mission-inputs",
    "fuel_path_mode": "mission",
    "occupants_include_crew": true,
    "units": {
      "mass": "lb",
      "arm": "in",
      "moment": "lb-in",
      "fuel": "US-gal",
      "fuel_rate": "US-gal/h"
    },
    "load": {
      "total_occupants": 2,
      "occupant_weight_mode": "assumed-average",
      "assumed_occupant_weight_lb": 180.0,
      "occupant_weights_lb": [],
      "baggage_weight_lb": 20.0,
      "fuel_input_mode": "explicit-gallons",
      "fuel_gallons": 20.0,
      "duration_hours": null
    },
    "ignored_saved_fields": [
      "type_id",
      "configuration_id",
      "tail_id",
      "occupant_seat_ids",
      "baggage_station_weights_lb",
      "fuel_states",
      "takeoff_progress"
    ],
    "items": [
      {
        "target": {
          "kind": "tail",
          "id": "wb_ac14a16f4ccc4f64959e85172dfbbfbe",
          "revision": 2,
          "label": "OWN-CALC"
        },
        "status": "within-supplied-limits",
        "rank": 1,
        "rank_metric": {
          "status_group": "fit",
          "data_quality": "actual-tail",
          "minimum_weight_margin_lb": 1500.0
        },
        "report": {
          "schema_version": "aviation/wb-calculation@1",
          "mission": {
            "id": "wb_d492207b4b5448448015bde7bf42b2c0",
            "kind": "mission",
            "revision": 1
          },
          "aircraft": {
            "type_id": "wb_537835417b20417897130ce1627c1111",
            "icao": "Z8CL",
            "configuration_id": "wb_b928575a0c344b1f92245d90decc6b01",
            "configuration_revision": 1,
            "configuration_name": "Owned calculator two-place",
            "seat_count": 2,
            "tail_id": "wb_ac14a16f4ccc4f64959e85172dfbbfbe",
            "registration": "OWN-CALC"
          },
          "bindings": [
            {
              "id": "wb_d492207b4b5448448015bde7bf42b2c0",
              "kind": "mission",
              "revision": 1
            },
            {
              "id": "wb_ac14a16f4ccc4f64959e85172dfbbfbe",
              "kind": "tail",
              "revision": 2
            },
            {
              "id": "wb_b928575a0c344b1f92245d90decc6b01",
              "kind": "configuration",
              "revision": 1
            },
            {
              "id": "wb_537835417b20417897130ce1627c1111",
              "kind": "type",
              "revision": 1
            },
            {
              "id": "wb_e8ce31b942f5402787e79ca211fc59c0",
              "kind": "empty_record",
              "revision": 1
            }
          ],
          "catalog_revision": 6,
          "context_origin": "proposed-target",
          "source_target": {
            "type_id": null,
            "configuration_id": null,
            "tail_id": "wb_ac14a16f4ccc4f64959e85172dfbbfbe"
          },
          "calculation_mode": "planning",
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
          "source_admission": "not-evaluated",
          "flight_eligibility": "not-evaluated",
          "estimate_basis": null,
          "cohort_summary": null,
          "coverage": {
            "scope": "one-saved-mission-and-selected-aircraft-context",
            "complete": false,
            "entered_fuel_path": false,
            "evaluated_fuel_paths": 1,
            "evaluated_assignments": 1,
            "examined_seat_nodes": 4,
            "payload_work": 24,
            "fuel_proposals": {
              "complete": false,
              "proposals": 1,
              "examined_nodes": 4,
              "work": 60,
              "reason": "exhausted-strategies"
            },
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
          "assumptions": [
            {
              "kind": "proposed-aircraft-context",
              "saved_placements_ignored": true
            },
            {
              "kind": "proposed-fuel-management",
              "approved_procedure": false,
              "abstract_progress_not_elapsed_time": true
            },
            {
              "kind": "occupant-average",
              "weight_lb": 180.0,
              "occupants": 2,
              "includes_pilot_and_crew": true
            }
          ],
          "fuel": {
            "schema_version": "aviation/wb-mission-fuel@1",
            "planning_only": true,
            "status": "calculated",
            "catalog_revision": 6,
            "mission": {
              "id": "wb_d492207b4b5448448015bde7bf42b2c0",
              "revision": 1,
              "kind": "mission"
            },
            "context": [
              {
                "id": "wb_ac14a16f4ccc4f64959e85172dfbbfbe",
                "revision": 2,
                "kind": "tail"
              },
              {
                "id": "wb_b928575a0c344b1f92245d90decc6b01",
                "revision": 1,
                "kind": "configuration"
              },
              {
                "id": "wb_537835417b20417897130ce1627c1111",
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
                "progress": 0.5,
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
                  "progress": 0.5,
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
                "notApplicable": "No separate zero-fuel limit in this synthetic fixture",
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
                "id": "bags-group"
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
                "progress": 0.5,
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
            "origin": "proposed-not-saved",
            "fuel_origin": "proposed-not-saved",
            "mission_patch": {
              "occupant_seat_ids": [
                "pax",
                "pilot"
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
                  "progress": 0.5,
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
              "takeoff_progress": 0.5,
              "type_id": "wb_537835417b20417897130ce1627c1111",
              "configuration_id": "wb_b928575a0c344b1f92245d90decc6b01",
              "tail_id": "wb_ac14a16f4ccc4f64959e85172dfbbfbe"
            }
          },
          "missing": [],
          "violations": []
        },
        "missing": []
      },
      {
        "target": {
          "kind": "configuration",
          "id": "wb_b928575a0c344b1f92245d90decc6b01",
          "revision": 1,
          "label": "Owned calculator two-place"
        },
        "status": "insufficient-data",
        "rank": 2,
        "rank_metric": {
          "status_group": "insufficient-data",
          "data_quality": "unresolved",
          "minimum_weight_margin_lb": null
        },
        "report": {
          "schema_version": "aviation/wb-calculation@1",
          "mission": {
            "id": "wb_d492207b4b5448448015bde7bf42b2c0",
            "kind": "mission",
            "revision": 1
          },
          "aircraft": {
            "type_id": "wb_537835417b20417897130ce1627c1111",
            "icao": "Z8CL",
            "configuration_id": "wb_b928575a0c344b1f92245d90decc6b01",
            "configuration_revision": 1,
            "configuration_name": "Owned calculator two-place",
            "seat_count": 2,
            "tail_id": null,
            "registration": null
          },
          "bindings": [
            {
              "id": "wb_d492207b4b5448448015bde7bf42b2c0",
              "kind": "mission",
              "revision": 1
            },
            {
              "id": "wb_b928575a0c344b1f92245d90decc6b01",
              "kind": "configuration",
              "revision": 1
            },
            {
              "id": "wb_537835417b20417897130ce1627c1111",
              "kind": "type",
              "revision": 1
            }
          ],
          "catalog_revision": 6,
          "context_origin": "proposed-target",
          "source_target": {
            "type_id": null,
            "configuration_id": null,
            "tail_id": "wb_ac14a16f4ccc4f64959e85172dfbbfbe"
          },
          "calculation_mode": "planning",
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
          "data_basis": "compatible-cohort-mean",
          "source_admission": "not-evaluated",
          "flight_eligibility": "ineligible-estimated-condition",
          "estimate_basis": {
            "kind": "compatible-cohort-mean",
            "planning_only": true,
            "configuration_id": "wb_b928575a0c344b1f92245d90decc6b01",
            "configuration_revision": 1,
            "catalog_revision": 6,
            "fingerprint": "e80989975b7405e717178fa3a1f7ae1b44ead6f8038634b77da4cdcff76ec6aa",
            "empirical_sample_count": 0,
            "condition": null,
            "empty_weight_lb": {
              "count": 0,
              "mean": null,
              "minimum": null,
              "maximum": null,
              "sample_stddev": null
            },
            "empty_moment_lb_in": {
              "count": 0,
              "mean": null,
              "minimum": null,
              "maximum": null,
              "sample_stddev": null
            },
            "paired_sample_covariance": null,
            "contributors": [],
            "observation_dates": {
              "first": null,
              "last": null
            },
            "population_confidence_established": false
          },
          "cohort_summary": {
            "status": "insufficient-data",
            "fingerprint": "e80989975b7405e717178fa3a1f7ae1b44ead6f8038634b77da4cdcff76ec6aa",
            "empirical_sample_count": 0,
            "exclusion_count": 0,
            "warnings": [
              "observed-compatible-cohort-not-population-confidence-or-flight-approval"
            ]
          },
          "coverage": {
            "scope": "one-saved-mission-and-selected-aircraft-context",
            "complete": false,
            "entered_fuel_path": false,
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
          "assumptions": [
            {
              "kind": "proposed-aircraft-context",
              "saved_placements_ignored": true
            }
          ],
          "fuel": {
            "schema_version": "aviation/wb-mission-fuel@1",
            "planning_only": true,
            "status": "calculated",
            "catalog_revision": 6,
            "mission": {
              "id": "wb_d492207b4b5448448015bde7bf42b2c0",
              "revision": 1,
              "kind": "mission"
            },
            "context": [
              {
                "id": "wb_b928575a0c344b1f92245d90decc6b01",
                "revision": 1,
                "kind": "configuration"
              },
              {
                "id": "wb_537835417b20417897130ce1627c1111",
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
            "admitted-compatible-cohort-mean"
          ],
          "violations": []
        },
        "missing": [
          "admitted-compatible-cohort-mean"
        ]
      }
    ],
    "has_more": false,
    "next_cursor": null,
    "coverage": {
      "scope": "one-cursor-bounded-page",
      "starts_at_catalog_beginning": true,
      "all_remaining_enumerated": true,
      "verification_complete": true,
      "outcomes_complete": false,
      "response_limited": false,
      "enumerated_candidates": 2,
      "captured_contexts": 2,
      "calculated_reports": 2,
      "returned_candidates": 2,
      "ranking_scope": "returned-page",
      "enumeration_order": "tail-first-then-ASCII-record-id",
      "rank_ties": "equal-status-group-quality-and-margin-share-rank"
    }
  },
  "unknown": {
    "schema_version": "aviation/wb-calculation@1",
    "mission": {
      "id": "wb_d492207b4b5448448015bde7bf42b2c0",
      "kind": "mission",
      "revision": 1
    },
    "aircraft": {
      "type_id": "wb_537835417b20417897130ce1627c1111",
      "icao": "Z8CL",
      "configuration_id": "wb_372e76955d93482988685fc7ad992658",
      "configuration_revision": 1,
      "configuration_name": "Owned unknown view geometry",
      "seat_count": null,
      "tail_id": null,
      "registration": null
    },
    "bindings": [
      {
        "id": "wb_d492207b4b5448448015bde7bf42b2c0",
        "kind": "mission",
        "revision": 1
      },
      {
        "id": "wb_372e76955d93482988685fc7ad992658",
        "kind": "configuration",
        "revision": 1
      },
      {
        "id": "wb_537835417b20417897130ce1627c1111",
        "kind": "type",
        "revision": 1
      }
    ],
    "catalog_revision": 7,
    "context_origin": "proposed-target",
    "source_target": {
      "type_id": null,
      "configuration_id": null,
      "tail_id": "wb_ac14a16f4ccc4f64959e85172dfbbfbe"
    },
    "calculation_mode": "planning",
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
    "data_basis": "compatible-cohort-mean",
    "source_admission": "not-evaluated",
    "flight_eligibility": "ineligible-estimated-condition",
    "estimate_basis": {
      "kind": "compatible-cohort-mean",
      "planning_only": true,
      "configuration_id": "wb_372e76955d93482988685fc7ad992658",
      "configuration_revision": 1,
      "catalog_revision": 7,
      "fingerprint": "9797063f42f07f329d2fecfb79f350e6838742d5b6d2c72f5b93aa9cb306c6b3",
      "empirical_sample_count": 0,
      "condition": null,
      "empty_weight_lb": {
        "count": 0,
        "mean": null,
        "minimum": null,
        "maximum": null,
        "sample_stddev": null
      },
      "empty_moment_lb_in": {
        "count": 0,
        "mean": null,
        "minimum": null,
        "maximum": null,
        "sample_stddev": null
      },
      "paired_sample_covariance": null,
      "contributors": [],
      "observation_dates": {
        "first": null,
        "last": null
      },
      "population_confidence_established": false
    },
    "cohort_summary": {
      "status": "insufficient-data",
      "fingerprint": "9797063f42f07f329d2fecfb79f350e6838742d5b6d2c72f5b93aa9cb306c6b3",
      "empirical_sample_count": 0,
      "exclusion_count": 0,
      "warnings": [
        "observed-compatible-cohort-not-population-confidence-or-flight-approval"
      ]
    },
    "coverage": {
      "scope": "one-saved-mission-and-selected-aircraft-context",
      "complete": false,
      "entered_fuel_path": false,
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
    "assumptions": [
      {
        "kind": "proposed-aircraft-context",
        "saved_placements_ignored": true
      }
    ],
    "fuel": {
      "schema_version": "aviation/wb-mission-fuel@1",
      "planning_only": true,
      "status": "calculated",
      "catalog_revision": 7,
      "mission": {
        "id": "wb_d492207b4b5448448015bde7bf42b2c0",
        "revision": 1,
        "kind": "mission"
      },
      "context": [
        {
          "id": "wb_372e76955d93482988685fc7ad992658",
          "revision": 1,
          "kind": "configuration"
        },
        {
          "id": "wb_537835417b20417897130ce1627c1111",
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
      "admitted-compatible-cohort-mean"
    ],
    "violations": []
  },
  "empirical": {
    "schema_version": "aviation/wb-calculation@1",
    "mission": {
      "id": "wb_3b1c87e9a8474f26be981c342d4f6887",
      "kind": "mission",
      "revision": 1
    },
    "aircraft": {
      "type_id": "wb_a98190f9823b4fa1b0f1bcfec2665b12",
      "icao": "Z8CL",
      "configuration_id": "wb_c8f1e63c98c049d59c65bae94c679ee5",
      "configuration_revision": 2,
      "configuration_name": "Owned calculator two-place",
      "seat_count": 2,
      "tail_id": null,
      "registration": null
    },
    "bindings": [
      {
        "id": "wb_3b1c87e9a8474f26be981c342d4f6887",
        "kind": "mission",
        "revision": 1
      },
      {
        "id": "wb_c8f1e63c98c049d59c65bae94c679ee5",
        "kind": "configuration",
        "revision": 2
      },
      {
        "id": "wb_a98190f9823b4fa1b0f1bcfec2665b12",
        "kind": "type",
        "revision": 1
      }
    ],
    "catalog_revision": 12,
    "context_origin": "saved-mission",
    "source_target": null,
    "calculation_mode": "planning",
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
    "data_basis": "compatible-cohort-mean",
    "source_admission": "not-evaluated",
    "flight_eligibility": "ineligible-estimated-condition",
    "estimate_basis": {
      "kind": "compatible-cohort-mean",
      "planning_only": true,
      "configuration_id": "wb_c8f1e63c98c049d59c65bae94c679ee5",
      "configuration_revision": 2,
      "catalog_revision": 12,
      "fingerprint": "847f7ac8ec2f5dd59e33d2e12a7ea7da93c73b5972b1b2708e923265e866d364",
      "empirical_sample_count": 2,
      "condition": {
        "weight": 1100.0,
        "moment": 14000.0,
        "cg": 12.727272727272727
      },
      "empty_weight_lb": {
        "count": 2,
        "mean": 1100.0,
        "minimum": 1000.0,
        "maximum": 1200.0,
        "sample_stddev": 141.4213562373095
      },
      "empty_moment_lb_in": {
        "count": 2,
        "mean": 14000.0,
        "minimum": 10000.0,
        "maximum": 18000.0,
        "sample_stddev": 5656.85424949238
      },
      "paired_sample_covariance": 800000.0,
      "contributors": [
        {
          "id": "wb_0476fc5ec3d342b2a8c03978b148d08f",
          "revision": 2,
          "observed_on": "2026-01-01",
          "source_id": "wb_15fbbc4f42c14fafbb3487df850b9496"
        },
        {
          "id": "wb_7fe9d213c03a40a68e99d52499cd248b",
          "revision": 2,
          "observed_on": "2026-01-01",
          "source_id": "wb_317e5bd5518842d4822c545390daf07f"
        }
      ],
      "observation_dates": {
        "first": "2026-01-01",
        "last": "2026-01-01"
      },
      "population_confidence_established": false
    },
    "cohort_summary": {
      "status": "empirical-mean",
      "fingerprint": "847f7ac8ec2f5dd59e33d2e12a7ea7da93c73b5972b1b2708e923265e866d364",
      "empirical_sample_count": 2,
      "exclusion_count": 2,
      "warnings": [
        "observed-compatible-cohort-not-population-confidence-or-flight-approval"
      ]
    },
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
    "assumptions": [
      {
        "kind": "occupant-average",
        "weight_lb": 180.0,
        "occupants": 2,
        "includes_pilot_and_crew": true
      }
    ],
    "fuel": {
      "schema_version": "aviation/wb-mission-fuel@1",
      "planning_only": true,
      "status": "calculated",
      "catalog_revision": 12,
      "mission": {
        "id": "wb_3b1c87e9a8474f26be981c342d4f6887",
        "revision": 1,
        "kind": "mission"
      },
      "context": [
        {
          "id": "wb_c8f1e63c98c049d59c65bae94c679ee5",
          "revision": 2,
          "kind": "configuration"
        },
        {
          "id": "wb_a98190f9823b4fa1b0f1bcfec2665b12",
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
        "weight": 1480.0,
        "moment": 14600.0,
        "cg": 9.864864864864865
      },
      "knots": [
        {
          "progress": 0.0,
          "weight": 1600.0,
          "moment": 17000.0
        },
        {
          "progress": 0.25,
          "weight": 1588.0,
          "moment": 16760.0
        },
        {
          "progress": 1.0,
          "weight": 1540.0,
          "moment": 15800.0
        }
      ],
      "envelope": {
        "withinEnvelope": true,
        "checks": [
          {
            "progress": 0.0,
            "weight": 1600.0,
            "moment": 17000.0,
            "cg": 10.625,
            "limits": {
              "forward": 0.0,
              "aft": 30.0
            },
            "withinEnvelope": true
          },
          {
            "progress": 0.25,
            "weight": 1588.0,
            "moment": 16760.0,
            "cg": 10.554156171284635,
            "limits": {
              "forward": 0.0,
              "aft": 30.0
            },
            "withinEnvelope": true
          },
          {
            "progress": 1.0,
            "weight": 1540.0,
            "moment": 15800.0,
            "cg": 10.25974025974026,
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
          "weight": 1600.0,
          "maximum": 3000.0,
          "margin": 1400.0,
          "notApplicable": null,
          "withinLimit": true,
          "phase": "ramp",
          "moment": 17000.0,
          "cg": 10.625
        },
        {
          "weight": 1588.0,
          "maximum": 3000.0,
          "margin": 1412.0,
          "notApplicable": null,
          "withinLimit": true,
          "phase": "takeoff",
          "moment": 16760.0,
          "cg": 10.554156171284635
        },
        {
          "weight": 1540.0,
          "maximum": 3000.0,
          "margin": 1460.0,
          "notApplicable": null,
          "withinLimit": true,
          "phase": "landing",
          "moment": 15800.0,
          "cg": 10.25974025974026
        },
        {
          "weight": 1480.0,
          "maximum": null,
          "margin": null,
          "notApplicable": "No separate zero-fuel limit in this synthetic fixture",
          "withinLimit": true,
          "phase": "zeroFuel",
          "moment": 14600.0,
          "cg": 9.864864864864865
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
          "id": "bags-group"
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
  "failure": {
    "schema_version": "aviation/wb-calculation@1",
    "mission": {
      "id": "wb_219b58ba55bc4457a959ce5f858f3291",
      "kind": "mission",
      "revision": 1
    },
    "aircraft": {
      "type_id": "wb_4ca0105e1c374c6e937514a705d0035c",
      "icao": "Z8CL",
      "configuration_id": "wb_3b3f1d83ef8746eeb70e2565c39193d8",
      "configuration_revision": 1,
      "configuration_name": "Owned calculator two-place",
      "seat_count": 2,
      "tail_id": "wb_79736b7a10814c67be741e58fb018ad1",
      "registration": "OWN-CALC"
    },
    "bindings": [
      {
        "id": "wb_219b58ba55bc4457a959ce5f858f3291",
        "kind": "mission",
        "revision": 1
      },
      {
        "id": "wb_79736b7a10814c67be741e58fb018ad1",
        "kind": "tail",
        "revision": 2
      },
      {
        "id": "wb_3b3f1d83ef8746eeb70e2565c39193d8",
        "kind": "configuration",
        "revision": 1
      },
      {
        "id": "wb_4ca0105e1c374c6e937514a705d0035c",
        "kind": "type",
        "revision": 1
      },
      {
        "id": "wb_f7669a639e2a44d5887e750772a4d20f",
        "kind": "empty_record",
        "revision": 1
      }
    ],
    "catalog_revision": 6,
    "context_origin": "saved-mission",
    "source_target": null,
    "calculation_mode": "planning",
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
    "status": "constraint-violation",
    "data_basis": "tail-record",
    "source_admission": "not-evaluated",
    "flight_eligibility": "not-evaluated",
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
    "assumptions": [
      {
        "kind": "occupant-average",
        "weight_lb": 180.0,
        "occupants": 2,
        "includes_pilot_and_crew": true
      }
    ],
    "fuel": {
      "schema_version": "aviation/wb-mission-fuel@1",
      "planning_only": true,
      "status": "calculated",
      "catalog_revision": 6,
      "mission": {
        "id": "wb_219b58ba55bc4457a959ce5f858f3291",
        "revision": 1,
        "kind": "mission"
      },
      "context": [
        {
          "id": "wb_79736b7a10814c67be741e58fb018ad1",
          "revision": 2,
          "kind": "tail"
        },
        {
          "id": "wb_3b3f1d83ef8746eeb70e2565c39193d8",
          "revision": 1,
          "kind": "configuration"
        },
        {
          "id": "wb_4ca0105e1c374c6e937514a705d0035c",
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
        "aft": 5.0
      },
      {
        "weight": 3000.0,
        "forward": 0.0,
        "aft": 5.0
      }
    ],
    "result_role": "example-failure",
    "result": {
      "withinLimits": false,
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
        "withinEnvelope": false,
        "checks": [
          {
            "progress": 0.0,
            "weight": 1500.0,
            "moment": 13000.0,
            "cg": 8.666666666666666,
            "limits": {
              "forward": 0.0,
              "aft": 5.0
            },
            "withinEnvelope": false
          },
          {
            "progress": 0.25,
            "weight": 1488.0,
            "moment": 12760.0,
            "cg": 8.575268817204302,
            "limits": {
              "forward": 0.0,
              "aft": 5.0
            },
            "withinEnvelope": false
          },
          {
            "progress": 1.0,
            "weight": 1440.0,
            "moment": 11800.0,
            "cg": 8.194444444444445,
            "limits": {
              "forward": 0.0,
              "aft": 5.0
            },
            "withinEnvelope": false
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
          "notApplicable": "No separate zero-fuel limit in this synthetic fixture",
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
          "id": "bags-group"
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
    "allocation": null,
    "missing": [],
    "violations": []
  },
  "plannerRecord": {
    "id": "wb_2067a102bce3474db4a9558750851e9a",
    "revision": 1,
    "created_at": "2026-12-06T14:19:46.511113+00:00",
    "updated_at": "2026-12-06T14:19:46.511113+00:00",
    "review_status": "none",
    "kind": "mission",
    "data": {
      "notes": "",
      "source_ids": [],
      "state": "draft",
      "review": null,
      "fuel_burn_gph": null,
      "fuel_burn_phase": "unspecified",
      "fuel_burn_conditions": null,
      "fuel_burn_source_id": null,
      "name": "Owned planner load",
      "type_id": null,
      "configuration_id": null,
      "tail_id": null,
      "calculation_mode": "planning",
      "occupants": 2,
      "occupant_weight_mode": "assumed-average",
      "assumed_occupant_weight_lb": 180.0,
      "occupant_weights_lb": [],
      "occupant_seat_ids": [],
      "baggage_weight_lb": 20.0,
      "baggage_station_weights_lb": {},
      "fuel_input_mode": "explicit-gallons",
      "fuel_gallons": 20.0,
      "duration_hours": null,
      "planned_burn_gallons": null,
      "taxi_fuel_gallons": 0.0,
      "climb_fuel_gallons": 0.0,
      "reserve_minutes": 0.0,
      "reserve_rate_mode": "unknown",
      "reserve_fuel_burn_gph": null,
      "reserve_fuel_burn_conditions": null,
      "reserve_fuel_burn_source_id": null,
      "fuel_states": [],
      "takeoff_progress": null
    },
    "catalog_revision": 7,
    "review_candidate": {
      "subject_sha256": "1ca15ff602b7faeb0870cec7585d08a97b4348fbd7c8621fd8f0de55cfaf94fb",
      "references": []
    }
  },
  "plannerActual": {
    "schema_version": "aviation/wb-calculation@1",
    "mission": {
      "id": "wb_2067a102bce3474db4a9558750851e9a",
      "kind": "mission",
      "revision": 1
    },
    "aircraft": {
      "type_id": "wb_c8014175019b4d58961a3991aac11f43",
      "icao": "Z8CL",
      "configuration_id": "wb_d45f86fd05974f22802abeb03208b0b2",
      "configuration_revision": 1,
      "configuration_name": "Owned calculator two-place",
      "seat_count": 2,
      "tail_id": "wb_39045a1c3fbd472daab0b86d0dd99f54",
      "registration": "OWN-CALC"
    },
    "bindings": [
      {
        "id": "wb_2067a102bce3474db4a9558750851e9a",
        "kind": "mission",
        "revision": 1
      },
      {
        "id": "wb_39045a1c3fbd472daab0b86d0dd99f54",
        "kind": "tail",
        "revision": 2
      },
      {
        "id": "wb_d45f86fd05974f22802abeb03208b0b2",
        "kind": "configuration",
        "revision": 1
      },
      {
        "id": "wb_c8014175019b4d58961a3991aac11f43",
        "kind": "type",
        "revision": 1
      },
      {
        "id": "wb_63e4654e53114f03aa1ca85a2a3b6f77",
        "kind": "empty_record",
        "revision": 1
      }
    ],
    "catalog_revision": 7,
    "context_origin": "proposed-target",
    "source_target": {
      "type_id": null,
      "configuration_id": null,
      "tail_id": null
    },
    "calculation_mode": "planning",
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
    "status": "within-supplied-limits",
    "data_basis": "tail-record",
    "source_admission": "not-evaluated",
    "flight_eligibility": "not-evaluated",
    "estimate_basis": null,
    "cohort_summary": null,
    "coverage": {
      "scope": "one-saved-mission-and-selected-aircraft-context",
      "complete": false,
      "entered_fuel_path": false,
      "evaluated_fuel_paths": 1,
      "evaluated_assignments": 1,
      "examined_seat_nodes": 4,
      "payload_work": 24,
      "fuel_proposals": {
        "complete": false,
        "proposals": 1,
        "examined_nodes": 4,
        "work": 32,
        "reason": "exhausted-strategies"
      },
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
    "assumptions": [
      {
        "kind": "proposed-aircraft-context",
        "saved_placements_ignored": true
      },
      {
        "kind": "static-carried-load",
        "trip_burn_modelled": false,
        "taxi_burn_modelled": false,
        "zero_burn_for_static_calculation": true,
        "flight_range_or_endurance_calculated": false
      },
      {
        "kind": "proposed-fuel-management",
        "approved_procedure": false,
        "abstract_progress_not_elapsed_time": true
      },
      {
        "kind": "occupant-average",
        "weight_lb": 180.0,
        "occupants": 2,
        "includes_pilot_and_crew": true
      }
    ],
    "fuel": {
      "schema_version": "aviation/wb-mission-fuel@1",
      "planning_only": true,
      "status": "calculated",
      "catalog_revision": 7,
      "mission": {
        "id": "wb_2067a102bce3474db4a9558750851e9a",
        "revision": 1,
        "kind": "mission"
      },
      "context": [
        {
          "id": "wb_39045a1c3fbd472daab0b86d0dd99f54",
          "revision": 2,
          "kind": "tail"
        },
        {
          "id": "wb_d45f86fd05974f22802abeb03208b0b2",
          "revision": 1,
          "kind": "configuration"
        },
        {
          "id": "wb_c8014175019b4d58961a3991aac11f43",
          "revision": 1,
          "kind": "type"
        }
      ],
      "selected_rate": null,
      "reserve_rate": null,
      "fuel": {
        "rampGallons": 20.0,
        "takeoffGallons": 20.0,
        "landingGallons": 20.0,
        "totalBurnGallons": 0.0,
        "taxiGallons": 0.0,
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
          "progress": 1.0,
          "weight": 1500.0,
          "moment": 13000.0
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
            "progress": 1.0,
            "weight": 1500.0,
            "moment": 13000.0,
            "cg": 8.666666666666666,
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
          "weight": 1500.0,
          "maximum": 3000.0,
          "margin": 1500.0,
          "notApplicable": null,
          "withinLimit": true,
          "phase": "takeoff",
          "moment": 13000.0,
          "cg": 8.666666666666666
        },
        {
          "weight": 1500.0,
          "maximum": 3000.0,
          "margin": 1500.0,
          "notApplicable": null,
          "withinLimit": true,
          "phase": "landing",
          "moment": 13000.0,
          "cg": 8.666666666666666
        },
        {
          "weight": 1380.0,
          "maximum": null,
          "margin": null,
          "notApplicable": "No separate zero-fuel limit in this synthetic fixture",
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
          "id": "bags-group"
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
          "progress": 1.0,
          "maximum": 0.0,
          "imbalance": 0.0,
          "margin": 0.0,
          "withinLimit": true
        }
      ]
    },
    "allocation": {
      "origin": "proposed-not-saved",
      "fuel_origin": "proposed-not-saved",
      "mission_patch": {
        "occupant_seat_ids": [
          "pax",
          "pilot"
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
            "progress": 1.0,
            "tank_gallons": {
              "left": 10.0,
              "right": 10.0
            }
          }
        ],
        "takeoff_progress": 0.0,
        "planned_burn_gallons": 0,
        "type_id": "wb_c8014175019b4d58961a3991aac11f43",
        "configuration_id": "wb_d45f86fd05974f22802abeb03208b0b2",
        "tail_id": "wb_39045a1c3fbd472daab0b86d0dd99f54"
      }
    },
    "missing": [],
    "violations": []
  },
  "plannerSearch": {
    "schema_version": "aviation/wb-mission-search@1",
    "planning_only": true,
    "mission": {
      "id": "wb_2067a102bce3474db4a9558750851e9a",
      "kind": "mission",
      "revision": 1
    },
    "catalog_revision": 7,
    "query_sha256": "917bcfe0b0ee6ba869d131f2fa1a3ed1c4b56124857a4f59438bab5ba5dad05e",
    "reference_policy": "empirical-only",
    "rate_policy": "mission-inputs",
    "fuel_path_mode": "static-carried",
    "occupants_include_crew": true,
    "units": {
      "mass": "lb",
      "arm": "in",
      "moment": "lb-in",
      "fuel": "US-gal",
      "fuel_rate": "US-gal/h"
    },
    "load": {
      "total_occupants": 2,
      "occupant_weight_mode": "assumed-average",
      "assumed_occupant_weight_lb": 180.0,
      "occupant_weights_lb": [],
      "baggage_weight_lb": 20.0,
      "fuel_input_mode": "explicit-gallons",
      "fuel_gallons": 20.0,
      "duration_hours": null
    },
    "ignored_saved_fields": [
      "type_id",
      "configuration_id",
      "tail_id",
      "occupant_seat_ids",
      "baggage_station_weights_lb",
      "fuel_states",
      "takeoff_progress"
    ],
    "items": [
      {
        "target": {
          "kind": "tail",
          "id": "wb_39045a1c3fbd472daab0b86d0dd99f54",
          "revision": 2,
          "label": "OWN-CALC"
        },
        "status": "within-supplied-limits",
        "rank": 1,
        "rank_metric": {
          "status_group": "fit",
          "data_quality": "actual-tail",
          "minimum_weight_margin_lb": 1500.0
        },
        "report": {
          "schema_version": "aviation/wb-calculation@1",
          "mission": {
            "id": "wb_2067a102bce3474db4a9558750851e9a",
            "kind": "mission",
            "revision": 1
          },
          "aircraft": {
            "type_id": "wb_c8014175019b4d58961a3991aac11f43",
            "icao": "Z8CL",
            "configuration_id": "wb_d45f86fd05974f22802abeb03208b0b2",
            "configuration_revision": 1,
            "configuration_name": "Owned calculator two-place",
            "seat_count": 2,
            "tail_id": "wb_39045a1c3fbd472daab0b86d0dd99f54",
            "registration": "OWN-CALC"
          },
          "bindings": [
            {
              "id": "wb_2067a102bce3474db4a9558750851e9a",
              "kind": "mission",
              "revision": 1
            },
            {
              "id": "wb_39045a1c3fbd472daab0b86d0dd99f54",
              "kind": "tail",
              "revision": 2
            },
            {
              "id": "wb_d45f86fd05974f22802abeb03208b0b2",
              "kind": "configuration",
              "revision": 1
            },
            {
              "id": "wb_c8014175019b4d58961a3991aac11f43",
              "kind": "type",
              "revision": 1
            },
            {
              "id": "wb_63e4654e53114f03aa1ca85a2a3b6f77",
              "kind": "empty_record",
              "revision": 1
            }
          ],
          "catalog_revision": 7,
          "context_origin": "proposed-target",
          "source_target": {
            "type_id": null,
            "configuration_id": null,
            "tail_id": null
          },
          "calculation_mode": "planning",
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
          "status": "within-supplied-limits",
          "data_basis": "tail-record",
          "source_admission": "not-evaluated",
          "flight_eligibility": "not-evaluated",
          "estimate_basis": null,
          "cohort_summary": null,
          "coverage": {
            "scope": "one-saved-mission-and-selected-aircraft-context",
            "complete": false,
            "entered_fuel_path": false,
            "evaluated_fuel_paths": 1,
            "evaluated_assignments": 1,
            "examined_seat_nodes": 4,
            "payload_work": 24,
            "fuel_proposals": {
              "complete": false,
              "proposals": 1,
              "examined_nodes": 4,
              "work": 32,
              "reason": "exhausted-strategies"
            },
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
          "assumptions": [
            {
              "kind": "proposed-aircraft-context",
              "saved_placements_ignored": true
            },
            {
              "kind": "static-carried-load",
              "trip_burn_modelled": false,
              "taxi_burn_modelled": false,
              "zero_burn_for_static_calculation": true,
              "flight_range_or_endurance_calculated": false
            },
            {
              "kind": "proposed-fuel-management",
              "approved_procedure": false,
              "abstract_progress_not_elapsed_time": true
            },
            {
              "kind": "occupant-average",
              "weight_lb": 180.0,
              "occupants": 2,
              "includes_pilot_and_crew": true
            }
          ],
          "fuel": {
            "schema_version": "aviation/wb-mission-fuel@1",
            "planning_only": true,
            "status": "calculated",
            "catalog_revision": 7,
            "mission": {
              "id": "wb_2067a102bce3474db4a9558750851e9a",
              "revision": 1,
              "kind": "mission"
            },
            "context": [
              {
                "id": "wb_39045a1c3fbd472daab0b86d0dd99f54",
                "revision": 2,
                "kind": "tail"
              },
              {
                "id": "wb_d45f86fd05974f22802abeb03208b0b2",
                "revision": 1,
                "kind": "configuration"
              },
              {
                "id": "wb_c8014175019b4d58961a3991aac11f43",
                "revision": 1,
                "kind": "type"
              }
            ],
            "selected_rate": null,
            "reserve_rate": null,
            "fuel": {
              "rampGallons": 20.0,
              "takeoffGallons": 20.0,
              "landingGallons": 20.0,
              "totalBurnGallons": 0.0,
              "taxiGallons": 0.0,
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
                "progress": 1.0,
                "weight": 1500.0,
                "moment": 13000.0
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
                  "progress": 1.0,
                  "weight": 1500.0,
                  "moment": 13000.0,
                  "cg": 8.666666666666666,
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
                "weight": 1500.0,
                "maximum": 3000.0,
                "margin": 1500.0,
                "notApplicable": null,
                "withinLimit": true,
                "phase": "takeoff",
                "moment": 13000.0,
                "cg": 8.666666666666666
              },
              {
                "weight": 1500.0,
                "maximum": 3000.0,
                "margin": 1500.0,
                "notApplicable": null,
                "withinLimit": true,
                "phase": "landing",
                "moment": 13000.0,
                "cg": 8.666666666666666
              },
              {
                "weight": 1380.0,
                "maximum": null,
                "margin": null,
                "notApplicable": "No separate zero-fuel limit in this synthetic fixture",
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
                "id": "bags-group"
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
                "progress": 1.0,
                "maximum": 0.0,
                "imbalance": 0.0,
                "margin": 0.0,
                "withinLimit": true
              }
            ]
          },
          "allocation": {
            "origin": "proposed-not-saved",
            "fuel_origin": "proposed-not-saved",
            "mission_patch": {
              "occupant_seat_ids": [
                "pax",
                "pilot"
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
                  "progress": 1.0,
                  "tank_gallons": {
                    "left": 10.0,
                    "right": 10.0
                  }
                }
              ],
              "takeoff_progress": 0.0,
              "planned_burn_gallons": 0,
              "type_id": "wb_c8014175019b4d58961a3991aac11f43",
              "configuration_id": "wb_d45f86fd05974f22802abeb03208b0b2",
              "tail_id": "wb_39045a1c3fbd472daab0b86d0dd99f54"
            }
          },
          "missing": [],
          "violations": []
        },
        "missing": []
      },
      {
        "target": {
          "kind": "configuration",
          "id": "wb_d45f86fd05974f22802abeb03208b0b2",
          "revision": 1,
          "label": "Owned calculator two-place"
        },
        "status": "insufficient-data",
        "rank": 2,
        "rank_metric": {
          "status_group": "insufficient-data",
          "data_quality": "unresolved",
          "minimum_weight_margin_lb": null
        },
        "report": {
          "schema_version": "aviation/wb-calculation@1",
          "mission": {
            "id": "wb_2067a102bce3474db4a9558750851e9a",
            "kind": "mission",
            "revision": 1
          },
          "aircraft": {
            "type_id": "wb_c8014175019b4d58961a3991aac11f43",
            "icao": "Z8CL",
            "configuration_id": "wb_d45f86fd05974f22802abeb03208b0b2",
            "configuration_revision": 1,
            "configuration_name": "Owned calculator two-place",
            "seat_count": 2,
            "tail_id": null,
            "registration": null
          },
          "bindings": [
            {
              "id": "wb_2067a102bce3474db4a9558750851e9a",
              "kind": "mission",
              "revision": 1
            },
            {
              "id": "wb_d45f86fd05974f22802abeb03208b0b2",
              "kind": "configuration",
              "revision": 1
            },
            {
              "id": "wb_c8014175019b4d58961a3991aac11f43",
              "kind": "type",
              "revision": 1
            }
          ],
          "catalog_revision": 7,
          "context_origin": "proposed-target",
          "source_target": {
            "type_id": null,
            "configuration_id": null,
            "tail_id": null
          },
          "calculation_mode": "planning",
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
          "data_basis": "compatible-cohort-mean",
          "source_admission": "not-evaluated",
          "flight_eligibility": "ineligible-estimated-condition",
          "estimate_basis": {
            "kind": "compatible-cohort-mean",
            "planning_only": true,
            "configuration_id": "wb_d45f86fd05974f22802abeb03208b0b2",
            "configuration_revision": 1,
            "catalog_revision": 7,
            "fingerprint": "f7436b0424ca7e51394580df249fb5cada746bf4b4320041aa322e11e9ba3841",
            "empirical_sample_count": 0,
            "condition": null,
            "empty_weight_lb": {
              "count": 0,
              "mean": null,
              "minimum": null,
              "maximum": null,
              "sample_stddev": null
            },
            "empty_moment_lb_in": {
              "count": 0,
              "mean": null,
              "minimum": null,
              "maximum": null,
              "sample_stddev": null
            },
            "paired_sample_covariance": null,
            "contributors": [],
            "observation_dates": {
              "first": null,
              "last": null
            },
            "population_confidence_established": false
          },
          "cohort_summary": {
            "status": "insufficient-data",
            "fingerprint": "f7436b0424ca7e51394580df249fb5cada746bf4b4320041aa322e11e9ba3841",
            "empirical_sample_count": 0,
            "exclusion_count": 0,
            "warnings": [
              "observed-compatible-cohort-not-population-confidence-or-flight-approval"
            ]
          },
          "coverage": {
            "scope": "one-saved-mission-and-selected-aircraft-context",
            "complete": false,
            "entered_fuel_path": false,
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
          "assumptions": [
            {
              "kind": "proposed-aircraft-context",
              "saved_placements_ignored": true
            },
            {
              "kind": "static-carried-load",
              "trip_burn_modelled": false,
              "taxi_burn_modelled": false,
              "zero_burn_for_static_calculation": true,
              "flight_range_or_endurance_calculated": false
            }
          ],
          "fuel": {
            "schema_version": "aviation/wb-mission-fuel@1",
            "planning_only": true,
            "status": "calculated",
            "catalog_revision": 7,
            "mission": {
              "id": "wb_2067a102bce3474db4a9558750851e9a",
              "revision": 1,
              "kind": "mission"
            },
            "context": [
              {
                "id": "wb_d45f86fd05974f22802abeb03208b0b2",
                "revision": 1,
                "kind": "configuration"
              },
              {
                "id": "wb_c8014175019b4d58961a3991aac11f43",
                "revision": 1,
                "kind": "type"
              }
            ],
            "selected_rate": null,
            "reserve_rate": null,
            "fuel": {
              "rampGallons": 20.0,
              "takeoffGallons": 20.0,
              "landingGallons": 20.0,
              "totalBurnGallons": 0.0,
              "taxiGallons": 0.0,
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
            "admitted-compatible-cohort-mean"
          ],
          "violations": []
        },
        "missing": [
          "admitted-compatible-cohort-mean"
        ]
      }
    ],
    "has_more": false,
    "next_cursor": null,
    "coverage": {
      "scope": "one-cursor-bounded-page",
      "starts_at_catalog_beginning": true,
      "all_remaining_enumerated": true,
      "verification_complete": true,
      "outcomes_complete": false,
      "response_limited": false,
      "enumerated_candidates": 2,
      "captured_contexts": 2,
      "calculated_reports": 2,
      "returned_candidates": 2,
      "ranking_scope": "returned-page",
      "enumeration_order": "tail-first-then-ASCII-record-id",
      "rank_ties": "equal-status-group-quality-and-margin-share-rank"
    }
  },
  "plannerTail": {
    "id": "wb_39045a1c3fbd472daab0b86d0dd99f54",
    "revision": 2,
    "created_at": "2026-12-06T14:19:46.436840+00:00",
    "updated_at": "2026-12-06T14:19:46.470740+00:00",
    "review_status": "none",
    "kind": "tail",
    "data": {
      "notes": "",
      "source_ids": [],
      "state": "entered",
      "review": null,
      "fuel_burn_gph": null,
      "fuel_burn_phase": "unspecified",
      "fuel_burn_conditions": null,
      "fuel_burn_source_id": null,
      "registration": "OWN-CALC",
      "configuration_id": "wb_d45f86fd05974f22802abeb03208b0b2",
      "configuration_revision": 1,
      "name": null,
      "serial_number": null,
      "current_empty_record_id": "wb_63e4654e53114f03aa1ca85a2a3b6f77"
    },
    "catalog_revision": 5,
    "review_candidate": {
      "subject_sha256": "1f87170fd5d2933f9eb0f705185df73fb669552c300c5ba64cd457ccbfd7317f",
      "references": [
        {
          "id": "wb_63e4654e53114f03aa1ca85a2a3b6f77",
          "kind": "empty_record",
          "revision": 1,
          "subject_sha256": "fe9e99fb3df65ee7e3675b024c063615db4a98ca6dacdf39eb4ed181fe224c1f"
        },
        {
          "id": "wb_d45f86fd05974f22802abeb03208b0b2",
          "kind": "configuration",
          "revision": 1,
          "subject_sha256": "7cd2c81814b525ec712d00b2e626cfe5b7e74f4e4b291cdcfe8a03869f3d4ab6"
        }
      ]
    }
  },
  "plannerType": {
    "id": "wb_c8014175019b4d58961a3991aac11f43",
    "revision": 1,
    "created_at": "2026-12-06T14:19:46.406162+00:00",
    "updated_at": "2026-12-06T14:19:46.406162+00:00",
    "review_status": "none",
    "kind": "type",
    "data": {
      "notes": "",
      "source_ids": [],
      "state": "draft",
      "review": null,
      "fuel_burn_gph": null,
      "fuel_burn_phase": "unspecified",
      "fuel_burn_conditions": null,
      "fuel_burn_source_id": null,
      "icao": "Z8CL",
      "name": null,
      "manufacturer": null,
      "model_family": null
    },
    "catalog_revision": 7,
    "review_candidate": {
      "subject_sha256": "025680fd19743fdf1f4095511671829da95713917233bb2ea8f72a7cb4de1218",
      "references": []
    }
  }
};
export default data;
