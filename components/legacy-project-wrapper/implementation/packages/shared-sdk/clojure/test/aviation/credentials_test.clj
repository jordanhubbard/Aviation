(ns aviation.credentials-test
  (:require [aviation.credentials :as credentials]
            [clojure.test :refer [deftest is testing]]))

(defn- reply [record]
  {:schema "aviation/credential-response@1"
   :data (assoc record :service "fixture-service")})

(defn- validate [value]
  (credentials/validate-resolve-response value "fixture-service" ["FIRST" "SECOND"]))

(deftest admits-unmanaged-tombstone-and-values
  (doseq [record [{:revision 0 :found false}
                  {:revision 2 :found false :key "SECOND"}
                  {:revision 3 :found true :key "FIRST" :value "synthetic"}
                  {:revision 4 :found true :key "SECOND" :value nil}]]
    (is (= (:data (reply record)) (validate (reply record))))))

(deftest refuses-invalid-resolve-replies-without-echoing-data
  (let [valid (reply {:revision 3 :found true :key "FIRST" :value "synthetic"})]
    (doseq [[label value] [["not an envelope" []]
                           ["foreign schema" (assoc valid :schema "foreign")]
                           ["non-map data" (assoc valid :data "synthetic")]
                           ["foreign service" (assoc-in valid [:data :service] "foreign")]
                           ["error field" (assoc-in valid [:data :error] nil)]
                           ["nonboolean found" (assoc-in valid [:data :found] 1)]
                           ["negative revision" (assoc-in valid [:data :revision] -1)]
                           ["unsafe revision" (assoc-in valid [:data :revision] 9007199254740992)]
                           ["fractional revision" (assoc-in valid [:data :revision] 1.5)]
                           ["missing value" (update valid :data dissoc :value)]
                           ["unknown key" (assoc-in valid [:data :key] "OTHER")]
                           ["unmanaged selection" (reply {:revision 0 :found false :key nil})]
                           ["unmanaged value" (reply {:revision 0 :found false :value nil})]
                           ["unmanaged found" (reply {:revision 0 :found true :value "synthetic"})]
                           ["tombstone value" (reply {:revision 9 :found false :key "FIRST" :value nil})]]]
      (testing label
        (is (thrown-with-msg? clojure.lang.ExceptionInfo #"^Invalid credential resolve response\.$"
                             (validate value)))))))
