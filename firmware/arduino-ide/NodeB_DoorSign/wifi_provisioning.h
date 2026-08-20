#pragma once

#include <Arduino.h>
#include <WiFi.h>
#include <WebServer.h>
#include <DNSServer.h>
#include <Preferences.h>

// DoorSign first-boot Wi-Fi provisioning for ESP32-C3.
// - No home/school Wi-Fi SSID or password is compiled into the sketch.
// - Credentials are stored in ESP32 NVS using Preferences.
// - If no credentials exist, or saved Wi-Fi cannot be reached at boot,
//   a local WPA2 SoftAP + captive-style HTTP portal is started.
// - Station connection attempts are non-blocking, so sensing and Node A
//   MC-38 debounce can continue while networking is unavailable.
// - Send WIFI_RESET followed by newline in Serial Monitor to erase saved
//   Wi-Fi credentials and restart into provisioning mode.
class DoorSignWiFiProvisioner {
 public:
  DoorSignWiFiProvisioner(const char* nodeLabel,
                          const char* apPrefix,
                          const char* apPassword = "doorsign-setup")
      : nodeLabel_(nodeLabel),
        apPrefix_(apPrefix),
        apPassword_(apPassword),
        server_(80) {}

  bool begin(uint32_t stationBootTimeoutMs = 12000) {
    WiFi.persistent(false);
    WiFi.setAutoReconnect(true);
    // ESP32-C3 Wi-Fi modem sleep can race the closed-source driver's RX paths
    // (esf_buf_recycle / ieee80211_decap / hostap_input) in both AP and STA
    // modes, causing Load access faults. These nodes are USB powered, so keep
    // the radio awake globally: first-boot portal, station operation, and the
    // recovery portal all run with sleep disabled.
    WiFi.setSleep(false);
    loadCredentials();

    if (savedSsid_.length() == 0) {
      Serial.println("No saved Wi-Fi credentials. First-boot setup portal required.");
      startPortal();
      return false;
    }

    Serial.printf("Saved Wi-Fi found for SSID '%s'. Starting non-blocking station connection...\n",
                  savedSsid_.c_str());
    WiFi.mode(WIFI_STA);
    WiFi.begin(savedSsid_.c_str(), savedPassword_.c_str());
    stationAttemptActive_ = true;
    stationAttemptDeadline_ = millis() + stationBootTimeoutMs;
    disconnectedSince_ = millis();
    return false;
  }

  void loop() {
    pollSerialCommand();

    if (portalActive_) {
      // In recent arduino-esp32 versions DNS replies are asynchronous; in
      // older cores processNextRequest() performs the work. This call is safe
      // for both behaviors.
      dnsServer_.processNextRequest();
      server_.handleClient();

      if (restartPending_ && millis() - restartRequestedAt_ >= 1200) {
        Serial.println("Restarting with newly saved Wi-Fi credentials...");
        delay(50);
        ESP.restart();
      }
      return;
    }

    const bool connectedNow = WiFi.status() == WL_CONNECTED;

    if (stationAttemptActive_) {
      if (connectedNow) {
        stationAttemptActive_ = false;
        wasConnected_ = true;
        disconnectedSince_ = 0;
        connectedEvent_ = true;
        Serial.printf("Wi-Fi connected. IP=%s RSSI=%d\n",
                      WiFi.localIP().toString().c_str(), WiFi.RSSI());
        return;
      }

      if (deadlineReached(stationAttemptDeadline_)) {
        stationAttemptActive_ = false;
        Serial.println("Saved Wi-Fi was not reachable at boot. Opening setup portal.");
        startPortal();
      }
      return;
    }

    if (connectedNow && !wasConnected_) {
      wasConnected_ = true;
      disconnectedSince_ = 0;
      connectedEvent_ = true;
      Serial.printf("Wi-Fi reconnected. IP=%s RSSI=%d\n",
                    WiFi.localIP().toString().c_str(), WiFi.RSSI());
    } else if (!connectedNow && wasConnected_) {
      wasConnected_ = false;
      disconnectedSince_ = millis();
      Serial.println("Wi-Fi connection lost; sensor acquisition continues.");
    } else if (!connectedNow && disconnectedSince_ == 0) {
      disconnectedSince_ = millis();
    }

    // Let ESP32 auto-reconnect first. If the configured network remains
    // unavailable, expose the local portal so the installation can move to a
    // different Wi-Fi network without recompiling firmware.
    if (!connectedNow && disconnectedSince_ != 0 &&
        millis() - disconnectedSince_ >= 30000) {
      Serial.println("Wi-Fi unavailable for 30 s. Opening recovery setup portal.");
      startPortal();
    }
  }

  bool connected() const { return WiFi.status() == WL_CONNECTED; }
  bool provisioningActive() const { return portalActive_; }
  String setupSsid() const { return apSsid_; }

  bool consumeConnectedEvent() {
    if (!connectedEvent_) return false;
    connectedEvent_ = false;
    return true;
  }

  void clearCredentialsAndRestart() {
    Preferences prefs;
    if (prefs.begin(kPrefsNamespace, false)) {
      prefs.clear();
      prefs.end();
    }
    Serial.println("Saved Wi-Fi credentials cleared from NVS.");
    delay(150);
    ESP.restart();
  }

 private:
  static constexpr const char* kPrefsNamespace = "doorsignwifi";
  static constexpr const char* kSsidKey = "ssid";
  static constexpr const char* kPassKey = "pass";

  const char* nodeLabel_;
  const char* apPrefix_;
  const char* apPassword_;
  WebServer server_;
  DNSServer dnsServer_;

  String savedSsid_;
  String savedPassword_;
  String apSsid_;
  String serialLine_;

  bool portalActive_ = false;
  bool routesConfigured_ = false;
  bool restartPending_ = false;
  bool connectedEvent_ = false;
  bool wasConnected_ = false;
  bool stationAttemptActive_ = false;
  unsigned long stationAttemptDeadline_ = 0;
  unsigned long restartRequestedAt_ = 0;
  unsigned long disconnectedSince_ = 0;

  static bool deadlineReached(unsigned long deadline) {
    return static_cast<long>(millis() - deadline) >= 0;
  }

  void loadCredentials() {
    Preferences prefs;
    if (!prefs.begin(kPrefsNamespace, true)) {
      savedSsid_ = "";
      savedPassword_ = "";
      return;
    }
    savedSsid_ = prefs.getString(kSsidKey, "");
    savedPassword_ = prefs.getString(kPassKey, "");
    prefs.end();
  }

  bool saveCredentials(const String& ssid, const String& password) {
    Preferences prefs;
    if (!prefs.begin(kPrefsNamespace, false)) return false;
    const size_t ssidWritten = prefs.putString(kSsidKey, ssid);
    const size_t passWritten = prefs.putString(kPassKey, password);
    prefs.end();
    savedSsid_ = ssid;
    savedPassword_ = password;
    return ssidWritten > 0 && (password.length() == 0 || passWritten > 0);
  }

  String buildSetupSsid() const {
    const uint32_t suffix = static_cast<uint32_t>(ESP.getEfuseMac() & 0xFFFFFFULL);
    char buf[7];
    snprintf(buf, sizeof(buf), "%06lX", static_cast<unsigned long>(suffix));
    return String(apPrefix_) + "-" + buf;
  }

  String portalHtml(const String& message = "") const {
    String html;
    html.reserve(2600);
    html += F("<!doctype html><html><head><meta charset='utf-8'>");
    html += F("<meta name='viewport' content='width=device-width,initial-scale=1'>");
    html += F("<title>DoorSign Wi-Fi Setup</title><style>");
    html += F("body{font-family:system-ui,sans-serif;background:#f5f7fb;margin:0;padding:24px;color:#172033}");
    html += F("main{max-width:520px;margin:5vh auto;background:white;padding:24px;border-radius:16px;box-shadow:0 8px 30px #0001}");
    html += F("input,button{box-sizing:border-box;width:100%;padding:12px;margin-top:8px;border-radius:9px;border:1px solid #b8c0cc;font-size:16px}");
    html += F("button{border:0;background:#172033;color:white;font-weight:700;margin-top:18px}");
    html += F("small{color:#5c6678}.msg{padding:10px;border-radius:8px;background:#eef3ff}</style></head><body><main>");
    html += F("<h1>DoorSign Wi-Fi Setup</h1><p>Device: <strong>");
    html += nodeLabel_;
    html += F("</strong></p>");
    if (message.length()) {
      html += F("<p class='msg'>");
      html += message;
      html += F("</p>");
    }
    html += F("<form method='POST' action='/save'>");
    html += F("<label>Wi-Fi SSID<input name='ssid' maxlength='32' autocomplete='off' required></label>");
    html += F("<label>Wi-Fi password<input name='password' type='password' maxlength='63' autocomplete='new-password'></label>");
    html += F("<button type='submit'>Save and connect</button></form>");
    html += F("<p><small>The home/school Wi-Fi password is stored only in this ESP32's NVS. It is not written to the Git repository. Open networks may leave the password blank.</small></p>");
    html += F("</main></body></html>");
    return html;
  }

  void redirectToPortal() {
    server_.sendHeader("Location", "http://192.168.4.1/", true);
    server_.sendHeader("Cache-Control", "no-store");
    server_.send(302, "text/plain", "DoorSign Wi-Fi setup");
  }

  void configureRoutesOnce() {
    if (routesConfigured_) return;

    server_.on("/", HTTP_GET, [this]() {
      server_.sendHeader("Cache-Control", "no-store");
      server_.send(200, "text/html", portalHtml());
    });

    server_.on("/save", HTTP_POST, [this]() {
      String ssid = server_.arg("ssid");
      String password = server_.arg("password");
      ssid.trim();

      if (ssid.length() == 0 || ssid.length() > 32 || password.length() > 63) {
        server_.send(400, "text/html", portalHtml("Invalid SSID or password length."));
        return;
      }

      if (!saveCredentials(ssid, password)) {
        server_.send(500, "text/html", portalHtml("Could not save credentials to NVS."));
        return;
      }

      server_.sendHeader("Cache-Control", "no-store");
      server_.send(200, "text/html",
                   portalHtml("Saved. This node will restart and join the configured Wi-Fi network."));
      restartPending_ = true;
      restartRequestedAt_ = millis();
    });

    // Common captive-portal probe paths used by major operating systems.
    server_.on("/generate_204", HTTP_GET, [this]() { redirectToPortal(); });
    server_.on("/hotspot-detect.html", HTTP_GET, [this]() { redirectToPortal(); });
    server_.on("/ncsi.txt", HTTP_GET, [this]() { redirectToPortal(); });
    server_.on("/connecttest.txt", HTTP_GET, [this]() { redirectToPortal(); });
    server_.onNotFound([this]() { redirectToPortal(); });

    routesConfigured_ = true;
  }

  void startPortal() {
    if (portalActive_) return;

    stationAttemptActive_ = false;
    WiFi.disconnect(false, false);
    apSsid_ = buildSetupSsid();
    const IPAddress apIp(192, 168, 4, 1);
    const IPAddress gateway(192, 168, 4, 1);
    const IPAddress subnet(255, 255, 255, 0);

    WiFi.mode(WIFI_AP_STA);
    WiFi.softAPConfig(apIp, gateway, subnet);
    if (!WiFi.softAP(apSsid_.c_str(), apPassword_)) {
      Serial.println("ERROR: could not start DoorSign setup SoftAP.");
      return;
    }

    configureRoutesOnce();
    if (!dnsServer_.start(53, "*", apIp)) {
      Serial.println("WARNING: captive DNS did not start. Use 192.168.4.1 manually.");
    }
    server_.begin();
    portalActive_ = true;
    wasConnected_ = false;

    Serial.println();
    Serial.println("=== DoorSign local Wi-Fi provisioning ===");
    Serial.printf("Setup SSID: %s\n", apSsid_.c_str());
    Serial.printf("Setup password: %s\n", apPassword_);
    Serial.println("Portal: http://192.168.4.1/");
    Serial.println("If the captive page does not open automatically, browse to that address.");
    Serial.println("========================================");
  }

  void pollSerialCommand() {
    while (Serial.available() > 0) {
      const char c = static_cast<char>(Serial.read());
      if (c == '\r') continue;
      if (c == '\n') {
        serialLine_.trim();
        serialLine_.toUpperCase();
        if (serialLine_ == "WIFI_RESET") {
          clearCredentialsAndRestart();
        }
        serialLine_ = "";
      } else if (serialLine_.length() < 64) {
        serialLine_ += c;
      }
    }
  }
};
