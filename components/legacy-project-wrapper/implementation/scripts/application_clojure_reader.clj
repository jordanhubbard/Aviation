;; Fixed reader worker: application forms are data, never evaluated or loaded.
(require '[clojure.string])
(import '[java.io StringReader PushbackReader]
        '[java.nio ByteBuffer]
        '[java.nio.charset StandardCharsets CodingErrorAction]
        '[java.security MessageDigest]
        '[java.util Base64 Locale])
(def max-source (* 512 1024))
(defn refuse [reason] (throw (ex-info "refused" {:reason reason})))
(defn b64 [^String text] (.encodeToString (Base64/getEncoder) (.getBytes text StandardCharsets/UTF_8)))
(defn sha [data] (apply str (map #(format "%02x" (bit-and 255 %)) (.digest (MessageDigest/getInstance "SHA-256") data))))
(def resolver
  (reify clojure.lang.LispReader$Resolver
    (currentNS [_] (symbol "audit.source"))
    (resolveClass [_ _] (refuse "unsupported"))
    (resolveAlias [_ _] (refuse "unsupported"))
    (resolveVar [_ _] (refuse "unsupported"))))
(defn reject-quote-readers [^String text]
  (let [size (.length text)]
    (loop [i 0 state :code]
      (when (< i size)
        (let [ch (.charAt text i)]
          (case state
            :comment (recur (inc i) (if (contains? #{\newline \return} ch) :code :comment))
            :string (cond
                      (= ch \\) (recur (min size (+ i 2)) :string)
                      (= ch \") (recur (inc i) :code)
                      :else (recur (inc i) :string))
            :code (cond
                    (= ch \;) (recur (inc i) :comment)
                    (= ch \") (recur (inc i) :string)
                    (= ch \\) (let [end (loop [j (min size (+ i 2))]
                                            (if (and (< j size) (Character/isLetterOrDigit (.charAt text j))) (recur (inc j)) j))]
                                  (recur end :code))
                    (contains? #{\` \~} ch) (refuse "unsupported")
                    :else (recur (inc i) :code))))))))

(defn census [text]
  (reject-quote-readers text)
  (let [nodes (atom 0) functions (atom []) html (atom []) html-bytes (atom 0)]
    (letfn [(candidate [^String value inert]
              (when (re-find #"(?i)<script\b" value)
                (when (> (swap! html-bytes + (alength (.getBytes value StandardCharsets/UTF_8))) (* 256 1024)) (refuse "bound"))
                (swap! html conj {:base64 (b64 value) :inert inert})))
            (visit [value depth quoted in-concat]
              (when (or (> depth 256) (> (swap! nodes inc) 200000)) (refuse "bound"))
              (let [head (when (seq? value) (first value))
                    core-head (when (and (symbol? head) (contains? #{nil "clojure.core"} (namespace head))) (name head))
                    quote-form (= core-head "quote")
                    concat-form (and (= core-head "str") (seq (next value)) (every? string? (next value)))]
                (when (contains? #{"defn" "defn-" "defmacro" "fn" "fn*" "defmethod"} core-head)
                  (let [named (second value) name (if (symbol? named) (str named) "<anonymous>")]
                    (when (or (> (alength (.getBytes name StandardCharsets/UTF_8)) 256) (>= (count @functions) 1024)) (refuse "bound"))
                    (swap! functions conj {:kind core-head :name (b64 name) :quoted quoted})))
                (when concat-form (candidate (apply str (next value)) quoted))
                (when (and (string? value) (not in-concat)) (candidate value quoted))
                (when-let [metadata (meta value)] (visit metadata (inc depth) true false))
                (cond
                  (map? value) (doseq [[k v] value] (visit k (inc depth) quoted false) (visit v (inc depth) quoted false))
                  (coll? value) (doseq [v value] (visit v (inc depth) (or quoted quote-form) (boolean concat-form))))))]
      (with-redefs [clojure.core/default-data-readers {}]
        (binding [*read-eval* false *data-readers* {} *default-data-reader-fn* (fn [& _] (refuse "unsupported"))
                  *reader-resolver* resolver]
          (let [reader (PushbackReader. (StringReader. text)) eof (Object.)]
            (loop []
              (let [form (read {:eof eof} reader)]
                (when-not (identical? eof form) (visit form 0 false false) (recur)))))))
      {:functions @functions :html @html})))
(try
  (when-not (= (clojure-version) "1.11.1") (refuse "unavailable"))
  (let [wire (.readNBytes System/in (inc (* 4 (quot (+ max-source 2) 3))))
        _ (when (> (alength wire) (* 4 (quot (+ max-source 2) 3))) (refuse "bound"))
        encoded (String. wire StandardCharsets/US_ASCII)
        raw (.decode (Base64/getDecoder) encoded)]
    (when (or (> (alength raw) max-source) (not= encoded (.encodeToString (Base64/getEncoder) raw))) (refuse "bound"))
    (let [decoder (doto (.newDecoder StandardCharsets/UTF_8) (.onMalformedInput CodingErrorAction/REPORT) (.onUnmappableCharacter CodingErrorAction/REPORT))
          text (str (.decode decoder (ByteBuffer/wrap raw))) text (if (.startsWith text "\uFEFF") (subs text 1) text)
          result (census text)
          function-json (map-indexed (fn [i f] (str "{\"ordinal\":" (inc i) ",\"kind\":\"" (:kind f) "\",\"nameBase64\":\"" (:name f) "\",\"quoted\":" (:quoted f) "}")) (:functions result))
          html-json (map (fn [h] (str "{\"htmlBase64\":\"" (:base64 h) "\",\"inert\":" (:inert h) "}")) (:html result))
          output (str "{\"schema\":\"aviation/clojure-reader@1\",\"clojureParserVersion\":\"1.11.1\",\"sourceSHA256\":\"" (sha raw)
                      "\",\"javaRuntimeVersionBase64\":\"" (b64 (System/getProperty "java.runtime.version"))
                      "\",\"sourceFunctions\":[" (clojure.string/join "," function-json) "],\"literalHTML\":[" (clojure.string/join "," html-json)
                      "],\"sourceExecuted\":false,\"targetNamespacesLoaded\":false,\"macroExpansionPerformed\":false,\"sourceLocationsEstablished\":false}")]
      (when (> (alength (.getBytes output StandardCharsets/UTF_8)) max-source) (refuse "bound"))
      (println output)))
  (catch Throwable error
    (let [reason (if (or (instance? StackOverflowError error) (instance? OutOfMemoryError error)) "bound" (or (:reason (ex-data error)) "unsupported"))]
      (println (str "{\"schema\":\"aviation/clojure-reader@1\",\"status\":\"refused\",\"reason\":\"" (if (contains? #{"bound" "unsupported" "unavailable"} reason) reason "unavailable") "\"}"))
      (System/exit 1))))
