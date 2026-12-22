/** Build step (next.config.ts): empties the SMAA lookup pictures that `postprocessing` carries as text. */
module.exports = (source) => source.replace(/(var (?:search|area)ImageDataURL_default = )"[^"]*"/g, '$1""');
