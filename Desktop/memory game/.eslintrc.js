module.exports = {
  root: true,
  extends: ['@react-native'],
  env: {
    jest: true,
  },
  ignorePatterns: ['dist-check/', 'node_modules/'],
  rules: {
    'react/react-in-jsx-scope': 'off',
    'no-void': 'off',
    'react-native/no-inline-styles': 'off',
  },
};
