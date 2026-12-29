function schwab_authCallback(request) {
//  var service = schwab_getService();
//  var isAuthorized = service.handleCallback(request);
  var isAuthorized = Schwab.handleCallback(request);
  if (isAuthorized) {
    return HtmlService.createHtmlOutput('Success! You can close this tab.');
  } else {
    return HtmlService.createHtmlOutput('!!! Authorization was denied !!!');
  }
}

class Schwab {

  /**
   * @returns {boolean} isAuthorized
   */
  static handleCallback(request) {
    var service = Schwab.getService_();
    return service.handleCallback(request);
  }

  /**
   * Gets current positions and cash balance from Schwab account.
   * @returns {{positions: Array<Object>, cashBalance: number}}
   */
  static getPositionsAndCash() {
    var service = Schwab.getService_();
    if (!service.hasAccess()) {
      Schwab.showSidebar_();
      throw new Error('Please log into Schwab using sidebar.');
    }
    var url = 'accounts/' + Schwab.accountHash + '?fields=positions';
    var responseText = Schwab.callTraderApi_(url);
    var accountData = JSON.parse(responseText);
    var acct = accountData?.securitiesAccount;
    var positions = acct?.positions || [];
    if (!Array.isArray(positions)) {
      throw new Error("Positions is not an array!");
    }
    var balances = acct?.currentBalances || {};
    var cashBalance = Number(balances.totalCash ?? balances.cashBalance ?? balances.availableFunds ?? 0);
    return {
      positions: positions,
      cashBalance: cashBalance
    };
  }

  /**
   * Gets dividends from Schwab account.
   * @param {Date} startDate Starting date for transactions.
   * @returns {Array} Array of dividend transactions.
   */
  static getDividends(startDate) {
    if (!startDate || !(startDate instanceof Date)) throw new TypeError("startDate is not a Date");
    var service = Schwab.getService_();
    if (!service.hasAccess()) {
      Schwab.showSidebar_();
      throw new Error('Please log into Schwab using sidebar.');
    }
    var endDate = new Date();
    var url = 'accounts/' + Schwab.accountHash + '/transactions?'
      + 'startDate=' + startDate.toISOString()
      + '&endDate=' + endDate.toISOString()
      + '&types=DIVIDEND_OR_INTEREST';
    //Logger.log(url);
    var responseText = Schwab.callTraderApi_(url);
    var txns = JSON.parse(responseText);
    if (!Array.isArray(txns)) 
      throw new Error("Transactions is not an array!");
    return txns;
  }

    /**
   * Gets current positions from Schwab account.
   * @returns {Array<Object>} Array of raw Schwab position objects.
   */
  static getPositions() {
    var service = Schwab.getService_();
    if (!service.hasAccess()) {
      Schwab.showSidebar_();
      throw new Error('Please log into Schwab using sidebar.');
    }
    var url = 'accounts/' + Schwab.accountHash + '?fields=positions';
    var responseText = Schwab.callTraderApi_(url);
    var accountData = JSON.parse(responseText);
    var positions = accountData?.securitiesAccount?.positions;
    if (!Array.isArray(positions)) {
      throw new Error("Positions is not an array!");
    }
    return positions;
  }

  /**
   * @private
   */
  static get accountHash() {
    if (!Schwab.accountHash_) Schwab.accountHash_ = Schwab.getAccountHash_();
      return Schwab.accountHash_;
  }

  /**
   * @private
   */
  static getService_() {
    if (Schwab.service_ != null) return Schwab.service_;
    var scriptProperties = PropertiesService.getScriptProperties();
    var schwab_apikey = scriptProperties.getProperty('schwab_apikey')
    var schwab_secret = scriptProperties.getProperty('schwab_secret')
    var encodedCredentials = Utilities.base64Encode(schwab_apikey + ":" + schwab_secret);
    Schwab.service_ = OAuth2.createService('Schwab')
      .setAuthorizationBaseUrl('https://api.schwabapi.com/v1/oauth/authorize')
      .setTokenUrl('https://api.schwabapi.com/v1/oauth/token')
      .setRefreshUrl('https://api.schwabapi.com/v1/oauth/token')
      .setClientId(schwab_apikey)
      .setClientSecret(schwab_secret)
      .setCallbackFunction('schwab_authCallback')
      .setParam('scope','readonly')
      .setTokenHeaders({'Authorization': 'Basic ' + encodedCredentials})
      .setPropertyStore(PropertiesService.getUserProperties());
    return Schwab.service_;
  }

  /** 
   * Shows the Authorization sidebar in Sheets.
   * @private 
   */
  static showSidebar_() {
    var service = Schwab.getService_();
    var authorizationUrl = service.getAuthorizationUrl();
    var template = HtmlService.createTemplate(
      '<a href="<?= authorizationUrl ?>" target="_blank">Authorize</a>. ' +
      'Run the import again once authorized.');
    template.authorizationUrl = authorizationUrl;
    var page = template.evaluate()
      .setTitle("Schwap API Auth")
      .setWidth(300);
    SpreadsheetApp.getUi().showSidebar(page);
  }

   /**
   * Calls the Schwab Trader API with the appropriate authorization.
   * @param {string} urlStub The sub-url to call.
   * @returns {string} Upon success, returns the response content as a string.
   * @throws {Error} If response code is not 200.
   * @private
   */
  static callTraderApi_(urlStub) {
    var service = Schwab.getService_();
    var url = 'https://api.schwabapi.com/trader/v1/' + urlStub;
    var response = UrlFetchApp.fetch(url, {
      headers: {
        Authorization: 'Bearer ' + service.getAccessToken()
      },
      muteHttpExceptions: true
    });
    var code = response.getResponseCode();
    if (code === 401) {
      service.reset();
      Schwab.showSidebar_();
      throw new Error('Schwab session expired (401). Please re-authorize using the sidebar.');
    }
    if (code !== 200) {
      throw new Error('Invalid response ' + code + ': ' + response.getContentText());
    }
    return response.getContentText();
  }

  /**
   * Gets the hash of the first Schwab account.
   * @returns {string} Hash value for account.
   * @throws {Error} If returned accounts object is not an array or is empty.
   * @private
   */
  static getAccountHash_() {
    var responseText = Schwab.callTraderApi_('accounts/accountNumbers');
    var accounts = JSON.parse(responseText);
    if (!Array.isArray(accounts) || accounts.length < 1)
      throw new Error("Accounts is not an array or is empty.");
    return accounts[0].hashValue;
  }
}

/** @private */
Schwab.service_ = null;

/** @private */
Schwab.accountHash_ = null;



