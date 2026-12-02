(ns aviation-missions.test-storage
  "Disposable test-only storage; production path selection remains untouched."
  (:require [aviation-missions.missions-storage :as missions]
            [aviation-missions.admin-auth :as admin-auth])
  (:import [java.nio.file Files Path FileVisitOption]
           [java.nio.file.attribute FileAttribute]))

(def ^:dynamic *directory* nil)

(defn file-path [name]
  (when-not *directory* (throw (IllegalStateException. "Storage fixture is not active")))
  (str (.resolve ^Path *directory* ^String name)))

(defn- remove-owned-tree! [^Path directory]
  ;; Files/walk does not follow symbolic links by default.
  (with-open [paths (Files/walk directory (make-array FileVisitOption 0))]
    (doseq [path (sort-by #(.getNameCount ^Path %) > (iterator-seq (.iterator paths)))]
      (Files/delete ^Path path))))

(defn with-storage [test-fn]
  (let [directory (Files/createTempDirectory "aviation-missions-test-" (make-array FileAttribute 0))]
    (try
      (binding [*directory* directory]
        (with-redefs [missions/missions-json-path (constantly (file-path "missions.json"))
                      missions/missions-txt-path (constantly (file-path "missions.txt"))
                      admin-auth/admins-file-path (file-path "admins.json")]
          (test-fn)))
      (finally (remove-owned-tree! directory)))))
