'use strict';

const VERSION = '1.0.0';

function createAnalytics(platform, targetName = 'xiaohongshu') {
  return {
    version: VERSION,
    send(eventName, payload = {}) {
      const data = { version: VERSION, platform: targetName, ...payload };
      try {
        if (platform && typeof platform.reportEvent === 'function') {
          platform.reportEvent(eventName, data);
        } else if (platform && typeof platform.reportAnalytics === 'function') {
          platform.reportAnalytics(eventName, data);
        }
      } catch (_) {}
    }
  };
}

module.exports = { VERSION, createAnalytics };
