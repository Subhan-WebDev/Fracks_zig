export default () => ({
  port: parseInt(process.env.PORT || "4000", 10),
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET,
    refreshSecret: process.env.JWT_REFRESH_SECRET,
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN,
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN,
  },
  chain: {
    restEndpoint:
      process.env.INDEXER_REST_ENDPOINT ||
      "https://public-zigchain-testnet-lcd.numia.xyz",
  },
});