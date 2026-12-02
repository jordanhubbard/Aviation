(ns aviation-missions.credentials-test
  (:require [clojure.test :refer :all]
            [cheshire.core :as json]
            [aviation.credentials :as store]
            [aviation-missions.credentials :as credentials]
            [aviation-missions.handlers :as handlers]
            [aviation-missions.admin-auth :as admin-auth]
            [aviation-missions.db :as db]
            [aviation-missions.e2e :as e2e])
  (:import [java.nio.charset StandardCharsets]
           [java.util HexFormat]
           [javax.crypto Mac]
           [javax.crypto.spec SecretKeySpec]))

(def legacy {"AVIATION_CREDENTIAL_CLIENT" "/disposable/client"
             "ADMIN_USERNAME" "stale-admin" "ADMIN_PASSWORD" "stale-password"})
(defn reply [key record]
  (json/generate-string {:schema "aviation/credential-response@1"
                         :data (merge {:service "aviation-missions-app"}
                                      (when (pos? (:revision record)) {:key key}) record)}))
(defn provider [records action]
  (with-redefs [credentials/environment #(get legacy %)
                e2e/enabled? (constantly false)
                store/resolve-record (fn [[key :as keys]]
                                       (is (= 1 (count keys)))
                                       (reply key (get @records key {:found false :revision 0})))]
    (action)))
(defn records [password]
  (atom {"ADMIN_USERNAME" {:found true :revision 1 :value "admin"}
         "ADMIN_PASSWORD" {:found true :revision 2 :value password}}))
(defn login [password]
  (handlers/admin-login {:body {:admin_name "admin" :password password}}))

(deftest rotation-and-revocation-override-stale-environment
  (let [values (records "synthetic-first-password")
        read credentials/simple-admin-configuration]
    (provider values
      #(do
         (is (= {:username "admin" :password "synthetic-first-password"} (read)))
         (swap! values assoc "ADMIN_PASSWORD" {:found true :revision 3 :value "synthetic-rotated-password"})
         (is (= "synthetic-rotated-password" (:password (read))))
         (swap! values assoc "ADMIN_PASSWORD" {:found false :revision 4})
         (is (nil? (:password (read))))
         (swap! values assoc "ADMIN_USERNAME" {:found false :revision 5})
         (is (nil? (:username (read))))
         (swap! values assoc "ADMIN_PASSWORD" {:found true :revision 6 :value ""})
         (is (= "" (:password (read))))
         (is (false? (credentials/usable-secret? (:password (read)))))))))

(deftest only-never-managed-fields-allow-explicit-legacy-values
  (provider (atom {}) #(is (= {:username "stale-admin" :password "stale-password"}
                              (credentials/simple-admin-configuration))))
  (with-redefs [credentials/environment (constantly nil) e2e/enabled? (constantly false)]
    (is (= {:username "admin" :password nil} (credentials/simple-admin-configuration)))))

(deftest malformed-or-unavailable-authority-never-falls-back
  (doseq [data [{:service "aviation-missions-app" :found true :revision 1 :key "ADMIN_USERNAME" :value 42}
                {:service "foreign" :found true :revision 1 :key "ADMIN_USERNAME" :value "private-fixture"}
                {:service "aviation-missions-app" :found true :revision 0 :value "private-fixture"}
                {:service "aviation-missions-app" :found false :revision 0 :key "ADMIN_USERNAME"}
                {:service "aviation-missions-app" :found false :revision 1 :key "FOREIGN"}
                {:service "aviation-missions-app" :found false :revision 1 :key "ADMIN_USERNAME" :value "private-fixture"}]]
    (with-redefs [credentials/environment #(get legacy %) e2e/enabled? (constantly false)
                  store/resolve-record (fn [_] (json/generate-string {:schema "aviation/credential-response@1" :data data}))]
      (try (credentials/simple-admin-configuration) (is false "invalid authority was accepted")
           (catch Exception error
             (is (credentials/unavailable? error))
             (is (not (.contains (.getMessage error) "private-fixture")))))))
  (with-redefs [credentials/environment #(get legacy %) e2e/enabled? (constantly false)
                store/resolve-record (fn [_] (throw (Exception. "private-fixture outage")))]
    (let [result (login "stale-password")]
      (is (= 503 (:status result)))
      (is (not (.contains (pr-str result) "private-fixture"))))))

(deftest handler-authorizes-current-password-before-creating-a-session
  (let [values (records "synthetic-first-password") sessions (atom [])]
    (provider values
      #(with-redefs [db/create-admin-session! (fn [name] (swap! sessions conj name) "fixture-session")]
         (is (= 401 (:status (login "stale-password"))))
         (is (= 200 (:status (login "synthetic-first-password"))))
         (swap! values assoc "ADMIN_PASSWORD" {:found true :revision 3 :value "synthetic-rotated-password"})
         (is (= 401 (:status (login "synthetic-first-password"))))
         (is (= 200 (:status (login "synthetic-rotated-password"))))
         (swap! values assoc "ADMIN_PASSWORD" {:found false :revision 4})
         (is (= 503 (:status (login "synthetic-rotated-password"))))
         (swap! values assoc "ADMIN_PASSWORD" {:found true :revision 5 :value ""})
         (is (= 503 (:status (login "synthetic-rotated-password"))))
         (is (= ["admin" "admin"] @sessions))))))

(deftest missing-or-malformed-input-never-probes-normal-authority
  (with-redefs [e2e/enabled? (constantly false)
                credentials/simple-admin-configuration (fn [] (throw (AssertionError. "provider reached")))
                db/create-admin-session! (fn [_] (throw (AssertionError. "mutation reached")))]
    (doseq [body [{:admin_name "admin"} {:admin_name "admin" :password ""}
                 {:admin_name "" :password "synthetic"} {:admin_name 42 :password "synthetic"}
                 {:admin_name "admin" :password 42} {:admin_name "admin" :password (apply str (repeat 16385 "a"))}]]
      (is (= 401 (:status (handlers/admin-login {:body body})))))))

(deftest email-admin-branch-retains-its-independent-policy
  (with-redefs [e2e/enabled? (constantly false)
                credentials/simple-admin-configuration (fn [] (throw (AssertionError. "simple provider reached")))
                admin-auth/authenticate-admin (fn [email password]
                                               (is (= ["fixture@example.invalid" "synthetic"] [email password]))
                                               {:email email :name "Fixture" :first_login false})
                db/create-admin-session! (fn [name] (is (= "fixture@example.invalid" name)) "fixture-session")]
    (let [result (handlers/admin-login {:body {:email "fixture@example.invalid" :password "synthetic"}})]
      (is (= 200 (:status result)))
      (is (= "fixture-session" (get-in result [:body :token]))))))

(deftest signed-isolated-login-never-consults-normal-provider
  (let [run (str "e2e_" (apply str (repeat 32 "a")))
        secret "synthetic-signing-key-for-isolated-auth-test"
        now 1800000000000 expiry (+ now 60000)
        mac (Mac/getInstance "HmacSHA256")]
    (.init mac (SecretKeySpec. (.getBytes secret StandardCharsets/UTF_8) "HmacSHA256"))
    (let [signature (.formatHex (HexFormat/of) (.doFinal mac (.getBytes (str "aviation-missions-app\n" run "\n" expiry) StandardCharsets/UTF_8)))
          request {:headers {"x-aviation-test-run" run "x-aviation-test-expires" (str expiry)
                             "x-aviation-test-signature" signature}
                   :body {:admin_name "admin" :password "synthetic"}}]
      (with-redefs-fn {#'e2e/run-id run #'e2e/secret secret #'e2e/current-time-ms (constantly now)
                       #'credentials/simple-admin-configuration (fn [] (throw (AssertionError. "normal provider reached")))
                       #'db/create-admin-session! (fn [_] (throw (AssertionError. "normal mutation reached")))}
        #(let [entered (atom false)
               wrapped (e2e/wrap-test-traffic (fn [received] (reset! entered true) (handlers/admin-login received)))
               result (wrapped request)]
           (is @entered "valid signed traffic must reach the explicit E2E admin guard")
           (is (= 403 (:status result)))
           (is (= "Admin login is unavailable in E2E runs" (get-in result [:body :error])))
           (reset! entered false)
           (is (= 403 (:status (wrapped (assoc-in request [:headers "x-aviation-test-signature"] (apply str (repeat 64 "0")))))))
           (is (false? @entered)))))))


(deftest signed-fixture-login-requires-the-isolated-database
  (let [run (str "e2e_" (apply str (repeat 32 "b")))
        secret "synthetic-signing-key-for-isolated-admin-fixture"
        now 1800000000000 expiry (+ now 60000)
        directory (str "/tmp/aviation-e2e/" run)
        isolated {:subname (str "file:" directory "/missions")}
        mac (Mac/getInstance "HmacSHA256") sessions (atom [])]
    (.init mac (SecretKeySpec. (.getBytes secret StandardCharsets/UTF_8) "HmacSHA256"))
    (let [signature (.formatHex (HexFormat/of) (.doFinal mac (.getBytes (str "aviation-missions-app\n" run "\n" expiry) StandardCharsets/UTF_8)))
          request {:headers {"x-aviation-test-run" run "x-aviation-test-expires" (str expiry)
                             "x-aviation-test-signature" signature}
                   :body {:admin_name "E2E Admin" :password run}}]
      (with-redefs-fn {#'e2e/run-id run #'e2e/secret secret #'e2e/current-time-ms (constantly now)
                       #'e2e/test-data-dir directory #'db/db-spec isolated
                       #'credentials/environment (fn [_] (throw (AssertionError. "normal environment reached")))
                       #'credentials/simple-admin-configuration (fn [] (throw (AssertionError. "normal provider reached")))
                       #'admin-auth/authenticate-admin (fn [& _] (throw (AssertionError. "normal account reached")))
                       #'db/create-admin-session! (fn [name]
                                                   (is (= isolated db/db-spec))
                                                   (swap! sessions conj name) "synthetic-isolated-session")}
        #(let [wrapped (e2e/wrap-test-traffic handlers/admin-login)
               result (wrapped request)]
           (is (= 200 (:status result)))
           (is (= "synthetic-isolated-session" (get-in result [:body :token])))
           (is (= 403 (:status (wrapped (assoc-in request [:body :password] "incorrect")))))
           (is (= 403 (:status (wrapped (assoc-in request [:body :admin_name] "normal-admin")))))
           (is (= 403 (:status (wrapped (assoc request :headers {})))))
           (with-redefs [db/db-spec {:subname "file:normal-must-not-be-used"}]
             (is (= 403 (:status (wrapped request)))))
           (with-redefs [e2e/test-data-dir nil]
             (is (= 403 (:status (wrapped request)))))
           (with-redefs [db/create-admin-session! (fn [_] (throw (Exception. "private-fixture-session-error")))]
             (let [failed (wrapped request)]
               (is (= 503 (:status failed)))
               (is (= "Isolated administrator session unavailable" (get-in failed [:body :error])))
               (is (not (.contains (pr-str failed) "private-fixture-session-error")))))
           (is (= ["E2E Admin"] @sessions)))))))
