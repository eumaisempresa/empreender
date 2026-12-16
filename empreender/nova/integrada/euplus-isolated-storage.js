/* Isolamento de armazenamento da cópia temporária Empreender. */
(function (root) {
  'use strict';
  var PREFIX = 'euplus.empreender.nova.20261216.';
  function key(k) { return PREFIX + String(k); }
  function wrap(base) {
    return {
      getItem: function (k) { return base.getItem(key(k)); },
      setItem: function (k, v) { return base.setItem(key(k), String(v)); },
      removeItem: function (k) { return base.removeItem(key(k)); },
      clear: function () { for (var i = base.length - 1; i >= 0; i--) { var k = base.key(i); if (k && k.indexOf(PREFIX) === 0) base.removeItem(k); } },
      key: function (i) { var found = []; for (var j = 0; j < base.length; j++) { var k = base.key(j); if (k && k.indexOf(PREFIX) === 0) found.push(k.slice(PREFIX.length)); } return found[i] || null; },
      get length() { var n = 0; for (var i = 0; i < base.length; i++) { var k = base.key(i); if (k && k.indexOf(PREFIX) === 0) n++; } return n; }
    };
  }
  root.EUPlusIsolatedStorage = wrap(root.localStorage);
  root.EUPlusIsolationNamespace = PREFIX;
})(window);
