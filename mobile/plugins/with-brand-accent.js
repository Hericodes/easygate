// Android's own pieces (the date picker, pop-up questions, the text cursor) in Look4Event purple, not the default teal.
const { AndroidConfig, withAndroidStyles } = require("expo/config-plugins");

module.exports = (config) =>
  withAndroidStyles(config, (styles) => {
    styles.modResults = AndroidConfig.Styles.assignStylesValue(styles.modResults, {
      add: true,
      parent: AndroidConfig.Styles.getAppThemeGroup(),
      name: "colorAccent",
      value: config.primaryColor,
    });
    return styles;
  });
