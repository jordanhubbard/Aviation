(ns aviation-missions.core
  (:require [ring.adapter.jetty :as jetty]
            [aviation.explanation :as explanation]
            [compojure.core :refer [defroutes GET POST PUT DELETE OPTIONS]]
            [compojure.route :as route]
            [ring.middleware.json :refer [wrap-json-body wrap-json-response]]
            [ring.middleware.cors :refer [wrap-cors]]
            [ring.middleware.defaults :refer [wrap-defaults site-defaults]]
            [ring.middleware.params :refer [wrap-params]]
            [ring.middleware.keyword-params :refer [wrap-keyword-params]]
            [ring.middleware.resource :refer [wrap-resource]]
            [ring.middleware.content-type :refer [wrap-content-type]]
            [ring.middleware.not-modified :refer [wrap-not-modified]]
            [ring.util.response :refer [response resource-response content-type status]]
            [aviation-missions.db :as db]
            [aviation-missions.e2e :as e2e]
            [aviation-missions.handlers :as handlers]
            [aviation-missions.missions-storage :as storage]
            [aviation-missions.swagger :as swagger]
            [clojure.tools.logging :as log]
            [clojure.string :as string])
  (:import [ch.qos.logback.classic Level Logger]
           [org.slf4j LoggerFactory])
  (:gen-class))

(def swagger-ui-html
  (str "<!DOCTYPE html>"
       "<html>"
       "<head>"
       "  <title>Aviation Mission Management API Documentation</title>"
       "  <link rel=\"stylesheet\" type=\"text/css\" href=\"https://unpkg.com/swagger-ui-dist@4.15.5/swagger-ui.css\" />"
       "  <style>"
       "    html { box-sizing: border-box; overflow: -moz-scrollbars-vertical; overflow-y: scroll; }"
       "    *, *:before, *:after { box-sizing: inherit; }"
       "    body { margin:0; background: #fafafa; }"
       "  </style>"
       "</head>"
       "<body>"
       "  <div id=\"swagger-ui\"></div>"
       "  <script src=\"https://unpkg.com/swagger-ui-dist@4.15.5/swagger-ui-bundle.js\"></script>"
       "  <script src=\"https://unpkg.com/swagger-ui-dist@4.15.5/swagger-ui-standalone-preset.js\"></script>"
       "  <script>"
       "    window.onload = function() {"
       "      const ui = SwaggerUIBundle({"
       "        url: '/swagger.json',"
       "        dom_id: '#swagger-ui',"
       "        deepLinking: true,"
       "        presets: ["
       "          SwaggerUIBundle.presets.apis,"
       "          SwaggerUIStandalonePreset"
       "        ],"
       "        plugins: ["
       "          SwaggerUIBundle.plugins.DownloadUrl"
       "        ],"
       "        layout: \"StandaloneLayout\""
       "      });"
       "    };"
       "  </script>"
       "</body>"
       "</html>"))

(defroutes app-routes
  (GET "/__e2e/status" []
    (if (e2e/enabled?)
      (response (db/test-store-state))
      {:status 404 :body {:error "Not found"}}))
  (POST "/__e2e/fixtures" request
    (if (e2e/enabled?)
      (let [{:keys [fixture_type record]} (:body request)]
        (if (and (= fixture_type "mission") (true? (:is_test_data record))
                 (= e2e/run-id (:test_run_id record)))
          (do (db/tag-test-schema!)
              (-> (response (db/create-mission! record)) (status 201)))
          (-> (response {:error "A mission tagged for this run is required"}) (status 400))))
      (-> (response {:error "Not found"}) (status 404))))
  (GET "/__e2e/runs/:run" [run]
    (if (and (e2e/enabled?) (= run e2e/run-id))
      (response (db/test-store-state))
      (-> (response {:error "Not found"}) (status 404))))
  (DELETE "/__e2e/runs/:run" [run]
    (if (and (e2e/enabled?) (= run e2e/run-id))
      (response (db/clear-test-store!))
      (-> (response {:error "Not found"}) (status 404))))
  ;; API Documentation
  (GET "/swagger.json" [] swagger/swagger-spec)
  (GET "/api" []
    (log/info "📚 Serving API documentation interface at /api")
    (-> (response swagger-ui-html)
        (content-type "text/html")))
  
  ;; Mission endpoints
  (GET "/missions" request (handlers/get-missions request))

  ;; JSON Import/Export endpoints (admin only) - must come before /missions/:id
  (GET "/missions/export" request ((handlers/admin-required handlers/export-missions) request))
  (GET "/missions/export/yaml" request (handlers/export-missions-yaml request))
  (POST "/missions/import" request ((handlers/admin-required handlers/import-missions) request))
  (POST "/missions/import/yaml" request ((handlers/admin-required handlers/import-missions-yaml) request))

  (GET "/missions/:id" [id] (handlers/get-mission id))
  (POST "/missions" request (handlers/create-mission request))
  (PUT "/missions/:id" [id :as request] (handlers/update-mission id request))
  (DELETE "/missions/:id" [id :as request] ((handlers/admin-required (fn [_] (handlers/delete-mission id))) request))

  ;; Mission interaction endpoints
  (POST "/missions/:id/comments" [id :as request] (handlers/add-comment id request))
  (GET "/missions/:id/comments" [id] (handlers/get-comments id))
  (POST "/missions/:id/reviews" [id :as request] (handlers/add-review id request))
  (GET "/missions/:id/reviews" [id] (handlers/get-reviews id))
  (POST "/missions/:id/rating" [id :as request] (handlers/add-rating id request))
  (GET "/missions/:id/rating/:pilot_name" [id pilot_name] (handlers/get-user-rating id pilot_name))
  (POST "/missions/:id/completed" [id :as request] (handlers/mark-completed id request))
  (GET "/missions/:id/completed" [id] (handlers/get-completions id))
  (POST "/missions/:id/completed/:completion-id/feedback" [id completion-id :as request]
    (handlers/add-completion-feedback id completion-id request))

  ;; Mission submission endpoints
  (POST "/submissions" request (handlers/create-submission request))
  (GET "/submissions" request ((handlers/admin-required handlers/get-submissions) request))
  (PUT "/submissions/:id/approve" [id :as request] ((handlers/admin-required (fn [_] (handlers/approve-submission id))) request))
  (PUT "/submissions/:id/reject" [id :as request] ((handlers/admin-required (fn [_] (handlers/reject-submission id))) request))

  ;; Mission update endpoints
  (GET "/updates/:id/status" [id] (handlers/get-mission-update-status id))
  (GET "/updates" request ((handlers/admin-required handlers/get-mission-updates) request))
  (PUT "/updates/:id/approve" [id :as request] ((handlers/admin-required (fn [_] (handlers/approve-mission-update id))) request))
  (PUT "/updates/:id/reject" [id :as request] ((handlers/admin-required (fn [_] (handlers/reject-mission-update id request))) request))

  ;; Admin endpoints
  (POST "/admin/login" request (handlers/admin-login request))
  (POST "/admin/setup-password" request (handlers/setup-admin-password request))
  (GET "/admin/status" request (handlers/check-admin-status request))
  (GET "/admin/users" request ((handlers/admin-required handlers/list-admin-users) request))
  (POST "/admin/users" request ((handlers/admin-required handlers/create-admin-user) request))
  (DELETE "/admin/users/:email" [email :as request] ((handlers/admin-required (fn [_] (handlers/delete-admin-user email))) request))
  
  ;; Health check
  (GET "/health" []
    (let [mission-count (count (db/get-all-missions))]
      (log/debug (format "Health check: API responding, %d missions available" mission-count))
      (response {:status "healthy" :missions_loaded mission-count})))
  
  ;; CORS preflight handler - handle OPTIONS requests for all API endpoints
  (OPTIONS "/*" []
    (-> (response "")
        (assoc-in [:headers "Access-Control-Allow-Origin"] "*")
        (assoc-in [:headers "Access-Control-Allow-Methods"] "GET, POST, PUT, DELETE, OPTIONS")
        (assoc-in [:headers "Access-Control-Allow-Headers"] "Content-Type, Authorization, Accept")
        (assoc-in [:headers "Access-Control-Max-Age"] "86400")))

  ;; Serve frontend static files - only for non-API routes
  (GET "/" [] (-> (resource-response "public/index.html")
                  (assoc-in [:headers "Content-Type"] "text/html; charset=utf-8")))

  (route/not-found {:status 404 :body {:error "Not found"}}))

(def app
  (-> app-routes
      ;; Apply CORS first to handle preflight OPTIONS requests
      (wrap-cors :access-control-allow-origin [#".*"]
                 :access-control-allow-methods [:get :post :put :delete :options]
                 :access-control-allow-headers ["Content-Type" "Authorization" "Accept"]
                 :access-control-max-age (str (* 60 60 24))) ; Servlet response headers are strings.
      wrap-keyword-params
      wrap-params
      (wrap-json-body {:keywords? true})
      wrap-json-response
      (wrap-resource "public")
      wrap-content-type
      wrap-not-modified
      ;; Disable anti-forgery and frame options for API compatibility
      (wrap-defaults (-> site-defaults
                         (assoc-in [:security :anti-forgery] false)
                         (assoc-in [:security :frame-options] false)))
      e2e/wrap-test-traffic
      (explanation/wrap-explanation "aviation-missions-app")))

(defn- configure-runtime-logging!
  "Use an ordinary INFO default; explicit native Logback configuration stays authoritative."
  []
  (when (string/blank? (System/getProperty "logback.configurationFile"))
    (.setLevel ^Logger (LoggerFactory/getLogger org.slf4j.Logger/ROOT_LOGGER_NAME)
               Level/INFO)))

(defn -main
  "Start the server"
  [& _args]
  (configure-runtime-logging!)
  (log/info "🚀 Aviation Mission Management System starting up...")

  ;; Phase 1: Database initialization
  (db/init-db!)
  (db/tag-test-schema!)

  ;; Phase 2: Mission data loading
  (log/info "📊 STARTUP PHASE 2: Loading mission data...")
  (let [existing-missions (db/get-all-missions)
        force-reseed (= "true" (System/getenv "FORCE_RESEED"))]
    (storage/ensure-missions-json! existing-missions)
    (if (or (empty? existing-missions) force-reseed)
      (do
        (when force-reseed
          (log/info "FORCE_RESEED=true, clearing existing missions and re-seeding..."))
        (when (and force-reseed (not (empty? existing-missions)))
          ;; Clear existing missions if force reseeding
          (log/info (format "Deleting %d existing missions before re-seed" (count existing-missions)))
          (doseq [mission existing-missions]
            (db/delete-mission! (:id mission))))
        (log/info "Database is empty, seeding with missions.json...")
        (try
          (storage/ensure-missions-json!)
          (storage/seed-db-from-json!)
          (let [loaded-count (count (db/get-all-missions))]
            (log/info (format "✅ STARTUP PHASE 2 COMPLETE: Loaded %d missions from missions.json" loaded-count)))
          (catch Exception e
            (log/warn (format "⚠️  Could not seed database with missions.json: %s" (.getMessage e))))))
      (log/info (format "✅ STARTUP PHASE 2 COMPLETE: Found %d existing missions in database" (count existing-missions)))))

  ;; Phase 3: API server startup
  (log/info "🌐 STARTUP PHASE 3: Starting API server...")
  (let [port (Integer/parseInt (or (System/getenv "PORT") (System/getenv "API_PORT") "3000"))]
    (log/info (format "Starting server on port %d" port))
    (log/info "✅ STARTUP PHASE 3 COMPLETE: API server ready and listening")
    (log/info "🎯 Aviation Mission Management System fully operational!")
    (jetty/run-jetty app {:port port :join? true})))
