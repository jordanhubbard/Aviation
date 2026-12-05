(ns aviation-missions.runtime-logging-test
  (:require [clojure.test :refer [deftest is use-fixtures]]
            [aviation-missions.core :as core])
  (:import [ch.qos.logback.classic Level Logger]
           [ch.qos.logback.core.read ListAppender]
           [org.slf4j LoggerFactory]))

(def property-name "logback.configurationFile")
(def logger-name "aviation-missions.runtime-logging-policy-test")

(use-fixtures :each
  (fn [test]
    (let [^Logger root (LoggerFactory/getLogger org.slf4j.Logger/ROOT_LOGGER_NAME)
          ^Logger logger (LoggerFactory/getLogger logger-name)
          old-property (System/getProperty property-name)
          old-root-level (.getLevel root)
          old-level (.getLevel logger)
          old-additive (.isAdditive logger)]
      (try
        (System/clearProperty property-name)
        (test)
        (finally
          (.setLevel root old-root-level)
          (.setLevel logger old-level)
          (.setAdditive logger old-additive)
          (if (nil? old-property)
            (System/clearProperty property-name)
            (System/setProperty property-name old-property)))))))

(deftest ordinary-startup-preserves-info-warnings-and-errors
  (let [^Logger root (LoggerFactory/getLogger org.slf4j.Logger/ROOT_LOGGER_NAME)
        ^Logger logger (LoggerFactory/getLogger logger-name)
        appenders (vec (iterator-seq (.iteratorForAppenders root)))
        capture (doto (ListAppender.) (.start))]
    (.setLevel root Level/DEBUG)
    (.setLevel logger nil)
    (.setAdditive logger false)
    (.addAppender logger capture)
    (try
      (#'core/configure-runtime-logging!)
      (is (= Level/INFO (.getLevel root)))
      (is (not (.isDebugEnabled logger)))
      (is (.isInfoEnabled logger))
      (is (.isWarnEnabled logger))
      (is (.isErrorEnabled logger))
      (.debug logger "synthetic-debug")
      (.info logger "synthetic-info")
      (.warn logger "synthetic-warning")
      (.error logger "synthetic-error")
      (is (= ["synthetic-info" "synthetic-warning" "synthetic-error"]
             (mapv #(.getFormattedMessage %) (.-list capture))))
      (is (= appenders (vec (iterator-seq (.iteratorForAppenders root)))))
      (finally
        (.detachAppender logger capture)
        (.stop capture)))))

(deftest explicit-native-configuration-is-not-overridden
  (let [^Logger root (LoggerFactory/getLogger org.slf4j.Logger/ROOT_LOGGER_NAME)]
    ;; Logback owns interpreting its native property; this policy never reads a file.
    (System/setProperty property-name "owned-test-configuration-not-loaded")
    (.setLevel root Level/WARN)
    (#'core/configure-runtime-logging!)
    (is (= Level/WARN (.getLevel root)))))

(deftest blank-property-selects-default-without-changing-explicit-child-levels
  (let [^Logger root (LoggerFactory/getLogger org.slf4j.Logger/ROOT_LOGGER_NAME)
        ^Logger logger (LoggerFactory/getLogger logger-name)]
    (System/setProperty property-name "  ")
    (.setLevel root Level/DEBUG)
    (.setLevel logger Level/DEBUG)
    (#'core/configure-runtime-logging!)
    (is (= Level/INFO (.getLevel root)))
    (is (= Level/DEBUG (.getLevel logger)))))
