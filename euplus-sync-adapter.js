/* EU+ access adapter: conteúdo público; integração opcional e desabilitada sem backend validado. */
(function (root) {
  'use strict';
  var script = document.currentScript, frontId = script && script.dataset.frontId, rootNode = document.getElementById('euplus-sync-root');
  var enabled = false; // A integração legada por código não pode ser reativada sem uma implementação nova e validada.
  function mount() {
    if (!rootNode || !root.EUPlusFrontStagingBridge || rootNode.dataset.mounted === 'true') return;
    rootNode.dataset.mounted = 'true';
    if (!enabled) {
      rootNode.innerHTML = '<section class="euplus-sync-panel euplus-access-panel" aria-labelledby="euplus-sync-title"><p class="euplus-eyebrow">EU+ · acesso aberto</p><h2 id="euplus-sync-title">Cadastro opcional</h2><p>O conteúdo já está aberto sem código de e-mail e sem passe com prazo. Neste ambiente, não há backend habilitado e validado para salvar cadastro, progresso ou trabalhos; não vamos afirmar que esses dados são sincronizados.</p><p>Você pode usar o andamento neste navegador e exportar uma cópia local. Atualizações e novidades são sempre uma escolha separada.</p></section>';
      return;
    }
    var bridge = root.EUPlusFrontStagingBridge;
    var legacyRoot = document.getElementById('euplus-legacy-recovery');
    if (legacyRoot && root.EUPlusLegacyRecovery) root.EUPlusLegacyRecovery.mountLegacyRecovery({
      root: legacyRoot,
      frontId: frontId,
      storage: root.localStorage,
      eventTarget: root,
      getMode: function () { return { mode: bridge.getMode() }; },
      getState: function () { return bridge.getLearningState(); },
      replaceState: function (value, isCurrent) { return bridge.replaceLearningState(value, isCurrent); },
      normalizeLegacy: function (value) { return bridge.normalizeLegacy(value); }
    });
    var client = root.EUPlusCourseClient.createClient({ enabled: enabled, bridgeUrl: root.EUPlusMF_BRIDGE_URL, bridgeOrigin: root.EUPlusMF_BRIDGE_ORIGIN, frontId: frontId, consent: false });
    var mounted = root.EUPlusSyncUI.mount({
      root: rootNode,
      client: client,
      frontId: frontId,
      title: 'Acesso e andamento · EU+ ' + frontId,
      getCourses: function () { return bridge.getCourses(); },
      getState: function () { return bridge.getLearningState(); },
      clearState: function () { return bridge.clearLearningState ? bridge.clearLearningState() : false; },
      replaceState: function (value, isCurrent) { return bridge.replaceLearningState(value, isCurrent); },
      getProgress: function (course) { return bridge.getProgress(course); },
      eventTarget: root
    });
    if (!enabled) {
      var status = mounted.panel.querySelector('[data-status]');
      if (status) status.textContent = root.location.origin === root.EUPlusMF_SITE_ORIGIN ? 'Acesso por código ainda não configurado nesta cópia.' : 'Acesso por código disponível somente no domínio oficial EU+.';
    }
  }
  root.addEventListener('euplus:front-ready', mount, { once: true });
  mount();
})(window);
