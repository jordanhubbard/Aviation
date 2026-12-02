(defproject aviation-shared-sdk-clojure "0.1.0"
  :description "Common Aviation SDK Ring explanation binding"
  :dependencies [[org.clojure/clojure "1.11.1"]]
  ;; Keep the official Central endpoint explicit; preserve inherited Clojars.
  :repositories [["central" {:url "https://repo.maven.apache.org/maven2/"
                              :snapshots false :checksum :fail}]]
  :source-paths ["src"]
  :test-paths ["test"])
