(ns aviation-missions.test-storage-test
  (:require [clojure.test :refer :all]
            [clojure.java.io :as io]
            [aviation-missions.test-storage :as fixture]
            [aviation-missions.missions-storage :as missions]
            [aviation-missions.admin-auth :as admin-auth])
  (:import [java.nio.file Files Path]
           [java.nio.file.attribute FileAttribute]))

(deftest independent-storage-restores-paths-and-preserves-sentinels
  (let [original-json missions/missions-json-path original-txt missions/missions-txt-path
        original-admin admin-auth/admins-file-path paths (atom [])]
    (fixture/with-storage
      #(let [outer (missions/missions-json-path) admin admin-auth/admins-file-path]
         (swap! paths conj outer)
         (spit outer "mission-sentinel") (spit admin "admin-sentinel")
         (fixture/with-storage
           (fn []
             (let [inner (missions/missions-json-path)]
               (swap! paths conj inner)
               (is (not= outer inner))
               (is (false? (.exists (io/file inner))))
               (spit inner "disposable")
               (is (not= admin admin-auth/admins-file-path)))))
         (is (= outer (missions/missions-json-path)))
         (is (= "mission-sentinel" (slurp outer)))
         (is (= "admin-sentinel" (slurp admin)))))
    (is (identical? original-json missions/missions-json-path))
    (is (identical? original-txt missions/missions-txt-path))
    (is (= original-admin admin-auth/admins-file-path))
    (doseq [path @paths] (is (false? (.exists (.getParentFile (io/file path))))))))

(deftest setup-and-callback-failures-clean-owned-storage
  (doseq [write-before-failure? [false true]]
    (let [directory (atom nil) original missions/missions-json-path]
      (is (thrown-with-msg? Exception #"synthetic fixture failure"
            (fixture/with-storage
              #(do (reset! directory fixture/*directory*)
                   (when write-before-failure? (spit (missions/missions-json-path) "disposable"))
                   (throw (Exception. "synthetic fixture failure"))))))
      (is (false? (.exists (.toFile ^Path @directory))))
      (is (identical? original missions/missions-json-path)))))

(deftest cleanup-does-not-follow-links-outside-its-allocation
  (fixture/with-storage
    #(let [sentinel (fixture/file-path "external-sentinel")]
       (spit sentinel "preserve")
       (fixture/with-storage
         (fn []
           (Files/createSymbolicLink (.resolve ^Path fixture/*directory* "link")
                                    (.getParent (.toPath (io/file sentinel))) (make-array FileAttribute 0))))
       (is (= "preserve" (slurp sentinel))))))
