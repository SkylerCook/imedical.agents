'use strict';
// 聚合入口：require('imedicalxc-doctor-graylog-tool-kit') 或 require('<path>/imedicalxc-doctor-graylog-tool-kit')
module.exports = {
  config: require('./config'),
  client: require('./graylog-client'),
  parse: require('./log-parse'),
  items: require('./items'),
  ownerIndex: require('./owner-index'),
  classify: require('./classify'),
  logSiteLocate: require('./log-site-locate'),
};
