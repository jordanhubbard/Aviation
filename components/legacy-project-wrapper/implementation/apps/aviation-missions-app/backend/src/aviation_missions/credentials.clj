(ns aviation-missions.credentials
  "Normal administrator credentials use the compiled service identity per attempt."
  (:require [aviation.credentials :as store]
            [aviation-missions.e2e :as e2e]
            [cheshire.core :as json]
            [clojure.string :as str])
  (:import [java.nio.charset StandardCharsets]
           [java.security MessageDigest]))

(defn environment [key] (System/getenv key))
(defn- unavailable []
  (ex-info "Administrator credential provider unavailable" {::unavailable true}))
(defn unavailable? [error] (true? (::unavailable (ex-data error))))

(defn- field [key default-value]
  (let [legacy #(or (environment key) default-value)]
    (if (seq (environment "AVIATION_CREDENTIAL_CLIENT"))
      (let [keys [key]
            reply (json/parse-string (store/resolve-record keys) true)
            {:keys [revision found value]}
            (store/validate-resolve-response reply "aviation-missions-app" keys)]
        (cond (zero? revision) (legacy)
              (not found) nil
              (string? value) value
              :else (throw (unavailable))))
      (legacy))))

(defn simple-admin-configuration
  "Read current fields. Managed absence and authority errors never use defaults."
  []
  (when (e2e/enabled?) (throw (unavailable)))
  (try
    {:username (field "ADMIN_USERNAME" "admin")
     :password (field "ADMIN_PASSWORD" nil)}
    (catch Exception _ (throw (unavailable)))))

(defn usable-secret? [value]
  (and (string? value) (not (str/blank? value))
       (<= (alength (.getBytes ^String value StandardCharsets/UTF_8)) 16384)))

(defn valid-name? [value]
  (and (usable-secret? value) (<= (count value) 255)))

(defn matches? [supplied expected]
  (and (usable-secret? supplied) (usable-secret? expected)
       (MessageDigest/isEqual (.getBytes ^String supplied StandardCharsets/UTF_8)
                              (.getBytes ^String expected StandardCharsets/UTF_8))))
