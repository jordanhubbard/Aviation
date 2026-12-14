(ns aviation.credentials
  "Backend JSON binding to the compiled per-service credential client.
  Callers may decode the returned JSON using their application JSON library."
  (:require [clojure.string :as string])
  (:import [java.io File]
           [java.nio.file Files LinkOption]
           [java.nio.file.attribute PosixFilePermission]
           [java.lang ProcessBuilder$Redirect]
           [java.nio.charset StandardCharsets]
           [java.util.concurrent CompletableFuture TimeUnit]))

(defn request-json
  "Send one JSON request over stdin; return the bounded JSON reply. No secret argv."
  ([request] (request-json (System/getenv "AVIATION_CREDENTIAL_CLIENT") request))
  ([executable request]
   (let [file (File. (or executable ""))
         input (.getBytes ^String request StandardCharsets/UTF_8)]
     (when-not (and (.isAbsolute file) (.isFile file) (not (Files/isSymbolicLink (.toPath file)))
                    (not-any? #{PosixFilePermission/GROUP_WRITE PosixFilePermission/OTHERS_WRITE}
                              (Files/getPosixFilePermissions (.toPath file) (make-array LinkOption 0)))
                    (<= (alength input) 65536))
       (throw (ex-info "Credential client is not configured or request is invalid." {})))
     (let [builder (ProcessBuilder. ^java.util.List [(str file)])
           env (.environment builder)
           path (System/getenv "PATH")
           endpoint (System/getenv "AVIATION_CREDENTIAL_ENDPOINT")
           socket (System/getenv "AVIATION_CREDENTIAL_SOCKET")]
       (.clear env)
       (doseq [[k v] [["PATH" path] ["AVIATION_CREDENTIAL_ENDPOINT" endpoint] ["AVIATION_CREDENTIAL_SOCKET" socket]] :when v] (.put env k v))
       (.redirectError builder ProcessBuilder$Redirect/DISCARD)
       (let [process (.start builder)
             result (CompletableFuture/supplyAsync
                      (reify java.util.function.Supplier
                        (get [_]
                          (with-open [output (.getOutputStream process)] (.write output input))
                          (with-open [stream (.getInputStream process)]
                            (let [data (.readNBytes stream 262145)]
                              (when (> (alength data) 262144) (throw (ex-info "Credential response exceeds limit." {})))
                              (String. data StandardCharsets/UTF_8))))))]
         (try
           (let [reply (.get result 4 TimeUnit/SECONDS)]
             (when-not (and (.waitFor process 100 TimeUnit/MILLISECONDS) (zero? (.exitValue process)))
               (throw (ex-info "Credential service request failed." {})))
             reply)
           (catch Exception _ (throw (ex-info "Credential service request failed." {})))
           (finally (.destroyForcibly process) (.cancel result true))))))))

(defn check-in [] (request-json "{\"operation\":\"check-in\"}"))
(defn get-record [key]
  (when-not (and (string? key) (re-matches #"[A-Za-z0-9][A-Za-z0-9_.-]{0,127}" key))
    (throw (ex-info "Invalid credential key." {})))
  (request-json (str "{\"operation\":\"get\",\"key\":\"" key "\"}")))

(defn resolve-record
  "Atomically select the first managed key/tombstone from one bounded alias group."
  [keys]
  (when-not (and (vector? keys) (<= 1 (count keys) 17)
                 (every? #(and (string? %) (re-matches #"[A-Za-z0-9][A-Za-z0-9_.-]{0,127}" %)) keys))
    (throw (ex-info "Invalid credential alias group." {})))
  (request-json (str "{\"operation\":\"resolve\",\"keys\":["
                     (string/join "," (map #(str "\"" % "\"") keys)) "]}")))

(defn validate-resolve-response
  "Validate decoded, keyword-keyed resolve JSON. Return data or throw a fixed error."
  [reply expected-service keys]
  (let [data (:data reply)
        found (:found data)
        revision (:revision data)
        key (:key data)]
    (when-not (and (map? reply)
                   (= "aviation/credential-response@1" (:schema reply))
                   (string? expected-service)
                   (not (string/blank? expected-service))
                   (map? data)
                   (= expected-service (:service data))
                   (vector? keys)
                   (not (contains? data :error))
                   (boolean? found)
                   (integer? revision)
                   (<= 0 revision 9007199254740991)
                   (if (zero? revision)
                     (and (false? found) (not (contains? data :key)))
                     (and (string? key) (some #{key} keys)))
                   (= found (contains? data :value)))
      (throw (ex-info "Invalid credential resolve response." {})))
    data))

(defn entries [] (request-json "{\"operation\":\"entries\"}"))
