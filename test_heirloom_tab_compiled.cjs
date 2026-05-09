var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// node_modules/is-plain-obj/index.js
var require_is_plain_obj = __commonJS({
  "node_modules/is-plain-obj/index.js"(exports, module2) {
    "use strict";
    module2.exports = (value) => {
      if (Object.prototype.toString.call(value) !== "[object Object]") {
        return false;
      }
      const prototype = Object.getPrototypeOf(value);
      return prototype === null || prototype === Object.prototype;
    };
  }
});

// node_modules/merge-options/index.js
var require_merge_options = __commonJS({
  "node_modules/merge-options/index.js"(exports, module2) {
    "use strict";
    var isOptionObject = require_is_plain_obj();
    var { hasOwnProperty } = Object.prototype;
    var { propertyIsEnumerable } = Object;
    var defineProperty = (object, name, value) => Object.defineProperty(object, name, {
      value,
      writable: true,
      enumerable: true,
      configurable: true
    });
    var globalThis = exports;
    var defaultMergeOptions = {
      concatArrays: false,
      ignoreUndefined: false
    };
    var getEnumerableOwnPropertyKeys = (value) => {
      const keys = [];
      for (const key in value) {
        if (hasOwnProperty.call(value, key)) {
          keys.push(key);
        }
      }
      if (Object.getOwnPropertySymbols) {
        const symbols = Object.getOwnPropertySymbols(value);
        for (const symbol of symbols) {
          if (propertyIsEnumerable.call(value, symbol)) {
            keys.push(symbol);
          }
        }
      }
      return keys;
    };
    function clone(value) {
      if (Array.isArray(value)) {
        return cloneArray(value);
      }
      if (isOptionObject(value)) {
        return cloneOptionObject(value);
      }
      return value;
    }
    function cloneArray(array) {
      const result = array.slice(0, 0);
      getEnumerableOwnPropertyKeys(array).forEach((key) => {
        defineProperty(result, key, clone(array[key]));
      });
      return result;
    }
    function cloneOptionObject(object) {
      const result = Object.getPrototypeOf(object) === null ? /* @__PURE__ */ Object.create(null) : {};
      getEnumerableOwnPropertyKeys(object).forEach((key) => {
        defineProperty(result, key, clone(object[key]));
      });
      return result;
    }
    var mergeKeys = (merged, source, keys, config) => {
      keys.forEach((key) => {
        if (typeof source[key] === "undefined" && config.ignoreUndefined) {
          return;
        }
        if (key in merged && merged[key] !== Object.getPrototypeOf(merged)) {
          defineProperty(merged, key, merge(merged[key], source[key], config));
        } else {
          defineProperty(merged, key, clone(source[key]));
        }
      });
      return merged;
    };
    var concatArrays = (merged, source, config) => {
      let result = merged.slice(0, 0);
      let resultIndex = 0;
      [merged, source].forEach((array) => {
        const indices = [];
        for (let k = 0; k < array.length; k++) {
          if (!hasOwnProperty.call(array, k)) {
            continue;
          }
          indices.push(String(k));
          if (array === merged) {
            defineProperty(result, resultIndex++, array[k]);
          } else {
            defineProperty(result, resultIndex++, clone(array[k]));
          }
        }
        result = mergeKeys(result, array, getEnumerableOwnPropertyKeys(array).filter((key) => !indices.includes(key)), config);
      });
      return result;
    };
    function merge(merged, source, config) {
      if (config.concatArrays && Array.isArray(merged) && Array.isArray(source)) {
        return concatArrays(merged, source, config);
      }
      if (!isOptionObject(source) || !isOptionObject(merged)) {
        return clone(source);
      }
      return mergeKeys(merged, source, getEnumerableOwnPropertyKeys(source), config);
    }
    module2.exports = function(...options) {
      const config = merge(clone(defaultMergeOptions), this !== globalThis && this || {}, defaultMergeOptions);
      let merged = { _: {} };
      for (const option of options) {
        if (option === void 0) {
          continue;
        }
        if (!isOptionObject(option)) {
          throw new TypeError("`" + option + "` is not an Option Object");
        }
        merged = merge(merged, { _: option }, config);
      }
      return merged._;
    };
  }
});

// node_modules/@react-native-async-storage/async-storage/lib/commonjs/AsyncStorage.js
var require_AsyncStorage = __commonJS({
  "node_modules/@react-native-async-storage/async-storage/lib/commonjs/AsyncStorage.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", {
      value: true
    });
    exports.default = void 0;
    var _mergeOptions = _interopRequireDefault(require_merge_options());
    function _interopRequireDefault(obj) {
      return obj && obj.__esModule ? obj : { default: obj };
    }
    var merge = _mergeOptions.default.bind({
      concatArrays: true,
      ignoreUndefined: true
    });
    function mergeLocalStorageItem(key, value) {
      const oldValue = window.localStorage.getItem(key);
      if (oldValue) {
        const oldObject = JSON.parse(oldValue);
        const newObject = JSON.parse(value);
        const nextValue = JSON.stringify(merge(oldObject, newObject));
        window.localStorage.setItem(key, nextValue);
      } else {
        window.localStorage.setItem(key, value);
      }
    }
    function createPromise(getValue, callback) {
      return new Promise((resolve, reject) => {
        try {
          const value = getValue();
          callback === null || callback === void 0 ? void 0 : callback(null, value);
          resolve(value);
        } catch (err) {
          callback === null || callback === void 0 ? void 0 : callback(err);
          reject(err);
        }
      });
    }
    function createPromiseAll(promises, callback, processResult) {
      return Promise.all(promises).then((result) => {
        const value = (processResult === null || processResult === void 0 ? void 0 : processResult(result)) ?? null;
        callback === null || callback === void 0 ? void 0 : callback(null, value);
        return Promise.resolve(value);
      }, (errors) => {
        callback === null || callback === void 0 ? void 0 : callback(errors);
        return Promise.reject(errors);
      });
    }
    var AsyncStorage2 = {
      /**
       * Fetches `key` value.
       */
      getItem: (key, callback) => {
        return createPromise(() => window.localStorage.getItem(key), callback);
      },
      /**
       * Sets `value` for `key`.
       */
      setItem: (key, value, callback) => {
        return createPromise(() => window.localStorage.setItem(key, value), callback);
      },
      /**
       * Removes a `key`
       */
      removeItem: (key, callback) => {
        return createPromise(() => window.localStorage.removeItem(key), callback);
      },
      /**
       * Merges existing value with input value, assuming they are stringified JSON.
       */
      mergeItem: (key, value, callback) => {
        return createPromise(() => mergeLocalStorageItem(key, value), callback);
      },
      /**
       * Erases *all* AsyncStorage for the domain.
       */
      clear: (callback) => {
        return createPromise(() => window.localStorage.clear(), callback);
      },
      /**
       * Gets *all* keys known to the app, for all callers, libraries, etc.
       */
      getAllKeys: (callback) => {
        return createPromise(() => {
          const numberOfKeys = window.localStorage.length;
          const keys = [];
          for (let i = 0; i < numberOfKeys; i += 1) {
            const key = window.localStorage.key(i) || "";
            keys.push(key);
          }
          return keys;
        }, callback);
      },
      /**
       * (stub) Flushes any pending requests using a single batch call to get the data.
       */
      flushGetRequests: () => void 0,
      /**
       * multiGet resolves to an array of key-value pair arrays that matches the
       * input format of multiSet.
       *
       *   multiGet(['k1', 'k2']) -> [['k1', 'val1'], ['k2', 'val2']]
       */
      multiGet: (keys, callback) => {
        const promises = keys.map((key) => AsyncStorage2.getItem(key));
        const processResult = (result) => result.map((value, i) => [keys[i], value]);
        return createPromiseAll(promises, callback, processResult);
      },
      /**
       * Takes an array of key-value array pairs.
       *   multiSet([['k1', 'val1'], ['k2', 'val2']])
       */
      multiSet: (keyValuePairs, callback) => {
        const promises = keyValuePairs.map((item) => AsyncStorage2.setItem(item[0], item[1]));
        return createPromiseAll(promises, callback);
      },
      /**
       * Delete all the keys in the `keys` array.
       */
      multiRemove: (keys, callback) => {
        const promises = keys.map((key) => AsyncStorage2.removeItem(key));
        return createPromiseAll(promises, callback);
      },
      /**
       * Takes an array of key-value array pairs and merges them with existing
       * values, assuming they are stringified JSON.
       *
       *   multiMerge([['k1', 'val1'], ['k2', 'val2']])
       */
      multiMerge: (keyValuePairs, callback) => {
        const promises = keyValuePairs.map((item) => AsyncStorage2.mergeItem(item[0], item[1]));
        return createPromiseAll(promises, callback);
      }
    };
    var _default = AsyncStorage2;
    exports.default = _default;
  }
});

// node_modules/@react-native-async-storage/async-storage/lib/commonjs/hooks.js
var require_hooks = __commonJS({
  "node_modules/@react-native-async-storage/async-storage/lib/commonjs/hooks.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", {
      value: true
    });
    exports.useAsyncStorage = useAsyncStorage;
    var _AsyncStorage = _interopRequireDefault(require_AsyncStorage());
    function _interopRequireDefault(obj) {
      return obj && obj.__esModule ? obj : { default: obj };
    }
    function useAsyncStorage(key) {
      return {
        getItem: (...args) => _AsyncStorage.default.getItem(key, ...args),
        setItem: (...args) => _AsyncStorage.default.setItem(key, ...args),
        mergeItem: (...args) => _AsyncStorage.default.mergeItem(key, ...args),
        removeItem: (...args) => _AsyncStorage.default.removeItem(key, ...args)
      };
    }
  }
});

// node_modules/@react-native-async-storage/async-storage/lib/commonjs/index.js
var require_commonjs = __commonJS({
  "node_modules/@react-native-async-storage/async-storage/lib/commonjs/index.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", {
      value: true
    });
    exports.default = void 0;
    Object.defineProperty(exports, "useAsyncStorage", {
      enumerable: true,
      get: function() {
        return _hooks.useAsyncStorage;
      }
    });
    var _AsyncStorage = _interopRequireDefault(require_AsyncStorage());
    var _hooks = require_hooks();
    function _interopRequireDefault(obj) {
      return obj && obj.__esModule ? obj : { default: obj };
    }
    var _default = _AsyncStorage.default;
    exports.default = _default;
  }
});

// test_heirloom_tab.mjs
var import_fs = __toESM(require("fs"), 1);

// src/data/homeConsumption.js
var HOME_CONSUMPTION = {
  // ─── Greens ──────────────────────────────────────────────────────────────
  radish_french_breakfast: {
    lbs_per_person_season: 3,
    unit_label: "lbs",
    notes: "Pull-and-replant \u2014 the whole root is harvested at once (not cut-and-come-again). Ready in 30 days; plan 2\u20133 successive sowings 3 weeks apart. 3 lbs/person is 2\u20133 rounds for a family of 4."
  },
  spinach_space: {
    lbs_per_person_season: 2,
    unit_label: "lbs",
    notes: "You are harvesting outer leaves weekly \u2014 the same plant keeps going. But spinach bolts (goes to seed) after ~20 warm days, so plan 2\u20133 succession sowings spaced 2\u20133 weeks apart. 2 lbs/person = ~4\u20135 ft of row per sowing for a family of 4 \u2014 a realistic fresh-salad target for a short bolt-prone season."
  },
  lettuce_mix: {
    lbs_per_person_season: 5,
    unit_label: "lbs",
    notes: "You are harvesting outer leaves weekly from the same plant (cut-and-come-again). Each planting lasts ~3 weeks before bolting in heat. Succession plant every 3 weeks for a continuous salad supply. 5 lbs/person for a family of 4 \u2014 roughly 1 salad bowl per week per person across the season."
  },
  arugula_standard: {
    lbs_per_person_season: 2,
    unit_label: "lbs",
    notes: "Harvest outer leaves weekly (same plant, keeps growing). Bolt-prone in heat \u2014 succession plant every 2\u20133 weeks. Used as a peppery accent, not primary salad base, so quantities stay low."
  },
  chard_rainbow: {
    lbs_per_person_season: 3,
    unit_label: "lbs",
    notes: "Harvest outer stalks weekly \u2014 the same plant keeps producing all season (does not bolt in heat like spinach). One planting lasts the whole season. 3 lbs/person \u2248 side dish every 2 weeks for a family of 4."
  },
  mizuna_standard: {
    lbs_per_person_season: 2,
    unit_label: "lbs",
    notes: "Harvest outer leaves weekly (cut-and-come-again). Mild bolt resistance \u2014 one planting lasts longer than spinach. Used as a salad accent alongside primary greens."
  },
  tatsoi_standard: { lbs_per_person_season: 2, unit_label: "lbs", notes: "Similar to mizuna; used in stir-fries and salads" },
  mustard_red_giant: { lbs_per_person_season: 1.5, unit_label: "lbs", notes: "Strong flavour limits volume \u2014 used as accent only" },
  mache_vit: {
    lbs_per_person_season: 3,
    unit_label: "lbs",
    notes: "Specialty green; small servings"
  },
  sorrel_french: {
    lbs_per_person_season: 2,
    unit_label: "lbs",
    notes: "Used in soups and sauces; perennial so lower seasonal need"
  },
  radicchio_rossa: {
    lbs_per_person_season: 3,
    unit_label: "lbs",
    notes: "Bitter; used in small amounts for salads"
  },
  endive_frisee: {
    lbs_per_person_season: 4,
    unit_label: "lbs",
    notes: "Specialty salad green"
  },
  asian_mix: {
    lbs_per_person_season: 6,
    unit_label: "lbs",
    notes: "Mix of fast greens; higher volume for stir-fry households"
  },
  watercress_standard: {
    lbs_per_person_season: 2,
    unit_label: "lbs",
    notes: "Garnish / salad accent; low volume crop"
  },
  purslane_golden: {
    lbs_per_person_season: 2,
    unit_label: "lbs",
    notes: "Foraged-style green; low regular consumption"
  },
  // ─── Brassica ────────────────────────────────────────────────────────────
  kale_red_russian: {
    lbs_per_person_season: 4,
    unit_label: "lbs",
    notes: "Harvest outer leaves weekly all season \u2014 kale is cold-hardy, does not bolt, and one planting lasts from spring through winter frost. 4 lbs/person = roughly 1 large bunch per month, which is realistic for most families without becoming a kale farm."
  },
  broccoli_belstar: {
    lbs_per_person_season: 5,
    unit_label: "lbs",
    notes: "Each plant gives one main head (~1 lb) then side shoots for several weeks. 5 lbs/person = 4\u20136 plants per person \u2014 a realistic target for a dedicated bed."
  },
  cabbage_storage: {
    lbs_per_person_season: 4,
    unit_label: "lbs",
    notes: "Each plant produces one head (2\u20133 lbs). 4 lbs/person = 1\u20132 heads per person for fresh use. Double if making sauerkraut."
  },
  pac_choi_joi: {
    lbs_per_person_season: 6,
    unit_label: "lbs",
    notes: "Quick cook; popular in Asian cuisines"
  },
  kohlrabi_kolibri: {
    lbs_per_person_season: 4,
    unit_label: "lbs",
    notes: "Specialty veg; novelty and snacking"
  },
  cauliflower_snowball: {
    lbs_per_person_season: 4,
    unit_label: "lbs",
    notes: "One plant = one head (~1.5\u20132 lbs). 4 lbs/person = 2\u20133 heads per person \u2014 modest and realistic."
  },
  brussels_sprouts: {
    lbs_per_person_season: 3,
    unit_label: "lbs",
    notes: "Long-season crop; each plant produces 1\u20132 lbs of sprouts over fall. 3 lbs/person is generous for most families."
  },
  collards_champion: {
    lbs_per_person_season: 6,
    unit_label: "lbs",
    notes: "Southern staple; braised slow, cooks way down"
  },
  napa_cabbage: {
    lbs_per_person_season: 6,
    unit_label: "lbs",
    notes: "Kimchi-makers may want more; base figure for average household"
  },
  romanesco: {
    lbs_per_person_season: 4,
    unit_label: "lbs",
    notes: "Specialty / premium crop; limited regular consumption"
  },
  // ─── Root ─────────────────────────────────────────────────────────────────
  carrot_nantes: {
    lbs_per_person_season: 8,
    unit_label: "lbs",
    notes: "One of the most-eaten backyard vegetables. 8 lbs/person = ~2 lbs/month through the season, covering raw snacking, cooked dishes, and some storage."
  },
  beet_chioggia: {
    lbs_per_person_season: 4,
    unit_label: "lbs",
    notes: "Fresh, roasted, and pickled. 4 lbs/person covers regular use; greens are also edible and add to yield."
  },
  turnip_hakurei: {
    lbs_per_person_season: 6,
    unit_label: "lbs",
    notes: "Salad turnips eaten raw; higher consumption than storage types"
  },
  parsnip_harris: {
    lbs_per_person_season: 4,
    unit_label: "lbs",
    notes: "Autumn / winter root; lower fresh consumption"
  },
  celeriac_monarch: {
    lbs_per_person_season: 3,
    unit_label: "lbs",
    notes: "Specialty root; used in soups and remoulade"
  },
  daikon_miyashige: {
    lbs_per_person_season: 6,
    unit_label: "lbs",
    notes: "Popular in Asian households; can double for pickling families"
  },
  rutabaga_laurentian: {
    lbs_per_person_season: 4,
    unit_label: "lbs",
    notes: "Storage root; moderate consumption"
  },
  potato_red_norland: {
    lbs_per_person_season: 15,
    unit_label: "lbs",
    notes: "USDA annual avg is 50 lbs but that includes all commercial sources. Backyard growers realistically harvest 10\u201320 lbs per person from a 4\xD78 bed. 15 lbs/person is a solid target without sizing a field."
  },
  sweet_potato_beauregard: {
    lbs_per_person_season: 5,
    unit_label: "lbs",
    notes: "3\u20135 slips per person yields ~5 lbs; more if you have the space. Good for baking and storage."
  },
  sunchoke_stampede: {
    lbs_per_person_season: 4,
    unit_label: "lbs",
    notes: "Digestive considerations limit volume; perennial"
  },
  parsley_root: {
    lbs_per_person_season: 2,
    unit_label: "lbs",
    notes: "Specialty ingredient; low standalone consumption"
  },
  salsify_mammoth: {
    lbs_per_person_season: 2,
    unit_label: "lbs",
    notes: "Rare in most households; grow for novelty"
  },
  // ─── Allium ──────────────────────────────────────────────────────────────
  scallions_evergreen: {
    lbs_per_person_season: 2,
    unit_label: "lbs",
    notes: 'Cut the tops weekly (leave ~1" above soil \u2014 they regrow). Succession sow every 3\u20134 weeks for a continuous garnish supply. 2 lbs/person covers constant cooking use for a family of 4.'
  },
  leek_giant_musselburgh: {
    lbs_per_person_season: 8,
    unit_label: "lbs",
    notes: "Soups, quiches; moderate volume"
  },
  onion_candy: {
    lbs_per_person_season: 8,
    unit_label: "lbs",
    notes: "USDA annual avg is ~20 lbs but most comes from grocery stores. 8 lbs/person from the garden = 1\u20132 onions per week through the harvest window \u2014 enough to cover fresh cooking without a full-scale operation."
  },
  cipollini_onion: {
    lbs_per_person_season: 5,
    unit_label: "lbs",
    notes: "Specialty onion; roasting and pickling"
  },
  garlic_music: {
    lbs_per_person_season: 5,
    unit_label: "lbs",
    notes: "Avg American: ~3 lbs; culinary households easily hit 5+"
  },
  shallots_ambition: {
    lbs_per_person_season: 4,
    unit_label: "lbs",
    notes: "French cooking staple; specialty households want more"
  },
  chives_standard: {
    lbs_per_person_season: 1,
    unit_label: "lbs",
    notes: "Garnish herb; small volume but succession-harvest all season"
  },
  ramps_wild: {
    lbs_per_person_season: 2,
    unit_label: "lbs",
    notes: "Seasonal specialty; short harvest window"
  },
  // ─── Legume ──────────────────────────────────────────────────────────────
  peas_sugar_snap: {
    lbs_per_person_season: 4,
    unit_label: "lbs",
    notes: "Short spring season \u2014 peas are done in 6\u20138 weeks. 4 lbs/person is a generous fresh-eating target; mostly eaten straight off the vine."
  },
  beans_green_bush: {
    lbs_per_person_season: 8,
    unit_label: "lbs",
    notes: "Fresh eating through summer. 8 lbs/person for a family of 4 = 32 lbs total \u2014 enough for regular side dishes and a small batch of canning without needing a massive planting."
  },
  edamame_besweet: {
    lbs_per_person_season: 6,
    unit_label: "lbs",
    notes: "Popular frozen/fresh snack"
  },
  fava_beans: {
    lbs_per_person_season: 5,
    unit_label: "lbs",
    notes: "Spring crop; moderate consumption"
  },
  cowpeas_iron_clay: {
    lbs_per_person_season: 4,
    unit_label: "lbs",
    notes: "Southern peas; can also be used as a cover crop"
  },
  runner_beans: { lbs_per_person_season: 6, unit_label: "lbs", notes: "Prolific climbing producer. 6 lbs/person is realistic for regular fresh eating." },
  snap_peas_cascadia: { lbs_per_person_season: 4, unit_label: "lbs", notes: "Similar to sugar snap; short spring season, fresh eating." },
  soybeans_midori: {
    lbs_per_person_season: 5,
    unit_label: "lbs",
    notes: "Specialty edamame style"
  },
  // ─── Herb ────────────────────────────────────────────────────────────────
  cilantro_santo: {
    lbs_per_person_season: 2,
    unit_label: "lbs",
    notes: "Bolts fast; succession plant. High-use households (salsa, curries) want more"
  },
  basil_genovese: {
    lbs_per_person_season: 2,
    unit_label: "lbs",
    notes: "Fresh use + pesto; 2 lbs is 6\u20138 large batches of pesto"
  },
  parsley_flat_leaf: {
    lbs_per_person_season: 2,
    unit_label: "lbs",
    notes: "Year-round use as garnish and in cooking"
  },
  dill_fernleaf: {
    lbs_per_person_season: 1,
    unit_label: "lbs",
    notes: "Pickling season plus fresh use; compact demand"
  },
  thyme_english: {
    lbs_per_person_season: 0.5,
    unit_label: "lbs",
    notes: "A little goes a long way; perennial so minimal planting needed"
  },
  oregano_greek: {
    lbs_per_person_season: 0.5,
    unit_label: "lbs",
    notes: "Dried and fresh; perennial"
  },
  sage_garden: {
    lbs_per_person_season: 0.3,
    unit_label: "lbs",
    notes: "Intense flavour; very small volume needed"
  },
  rosemary_tuscan_blue: {
    lbs_per_person_season: 0.3,
    unit_label: "lbs",
    notes: "Perennial shrub; once established, barely needs replanting"
  },
  mint_spearmint: {
    lbs_per_person_season: 1,
    unit_label: "lbs",
    notes: "Tea, cocktails, and cooking. Invasive \u2014 contain to pots"
  },
  lemon_balm: {
    lbs_per_person_season: 0.5,
    unit_label: "lbs",
    notes: "Tea herb; light usage"
  },
  tarragon_french: {
    lbs_per_person_season: 0.3,
    unit_label: "lbs",
    notes: "French cooking accent; very small volumes"
  },
  fennel_bronze: {
    lbs_per_person_season: 4,
    unit_label: "lbs",
    notes: "Bulb + fronds used; 4 lbs \u2248 6\u20138 bulbs for roasting, salads"
  },
  chervil_curled: {
    lbs_per_person_season: 1,
    unit_label: "lbs",
    notes: "Rarely grown in US; specialty French herb"
  },
  lavender_hidcote: {
    lbs_per_person_season: null,
    // flowers; use stems
    unit_label: "stems",
    stems_per_week: 5,
    weeks_season: 6,
    notes: "Culinary and ornamental; stems_per_week \xD7 weeks gives bunching target"
  },
  chamomile_german: {
    lbs_per_person_season: 0.3,
    unit_label: "lbs",
    notes: "Dried flowers for tea; very small volume"
  },
  // ─── Nightshade ──────────────────────────────────────────────────────────
  tomato_heirloom_beefsteak: {
    lbs_per_person_season: 15,
    unit_label: "lbs",
    notes: "Fresh slicing all summer. 15 lbs/person = 2\u20133 plants per person \u2014 enough for daily fresh eating without becoming a sauce factory. Double if you plan to can."
  },
  cherry_tomato_sungold: {
    lbs_per_person_season: 6,
    unit_label: "lbs",
    notes: "Snacking tomato \u2014 1 plant per person is usually plenty. 6 lbs/person accounts for the kid factor and grazing straight off the vine."
  },
  pepper_sweet: {
    lbs_per_person_season: 6,
    unit_label: "lbs",
    notes: "Fresh eating, stuffed peppers, roasting. 6 lbs/person = 2\u20133 plants per person."
  },
  pepper_jalape\u00F1o: {
    lbs_per_person_season: 3,
    unit_label: "lbs",
    notes: "Spicy households may want more; 3 lbs fills a year of pickling"
  },
  eggplant_ichiban: {
    lbs_per_person_season: 6,
    unit_label: "lbs",
    notes: "Roasting, baba ganoush; moderate consumption"
  },
  tomatillo_grande: {
    lbs_per_person_season: 6,
    unit_label: "lbs",
    notes: "Salsa verde use; SW cuisine households want more"
  },
  ground_cherry_cossack: {
    lbs_per_person_season: 3,
    unit_label: "lbs",
    notes: "Novelty fruit; snacking and jam"
  },
  hot_pepper_habanero: {
    lbs_per_person_season: 1,
    unit_label: "lbs",
    notes: "Very hot; 1 lb is a substantial supply for most households"
  },
  // ─── Cucurbit ────────────────────────────────────────────────────────────
  cucumber_marketmore: {
    lbs_per_person_season: 6,
    unit_label: "lbs",
    notes: "Fresh slicing + pickling. 6 lbs/person = 1\u20132 plants per person; cucumbers are prolific so resist over-planting."
  },
  zucchini_black_beauty: {
    lbs_per_person_season: 6,
    unit_label: "lbs",
    notes: "The most prolific plant in the garden \u2014 1 plant easily feeds 2 people all season. 6 lbs/person is the realistic consumption target before zucchini fatigue sets in."
  },
  summer_squash_pattypan: {
    lbs_per_person_season: 4,
    unit_label: "lbs",
    notes: "Similar in output to zucchini. If growing both, halve quantities of each."
  },
  butternut_squash: {
    lbs_per_person_season: 8,
    unit_label: "lbs",
    notes: "Storage crop; roasting and soup through winter. 8 lbs/person = 2\u20133 large squash per person."
  },
  kabocha_squash: {
    lbs_per_person_season: 5,
    unit_label: "lbs",
    notes: "Dense sweet flesh. 5 lbs/person = 1\u20132 fruits per person for seasonal use."
  },
  delicata_squash: {
    lbs_per_person_season: 4,
    unit_label: "lbs",
    notes: "No-peel thin skin; popular quick-roasting variety. 4 lbs/person = 2\u20133 fruit per person."
  },
  pumpkin_jack: {
    lbs_per_person_season: 5,
    unit_label: "lbs",
    notes: "Cooking pumpkin + decorative. 5 lbs/person = 1\u20132 fruits per person for autumn use."
  },
  cantaloupe_ambrosia: {
    lbs_per_person_season: 5,
    unit_label: "lbs",
    notes: "Summer fruit. 5 lbs/person = 1\u20133 melons per person across the season \u2014 a realistic home garden target without overplanting."
  },
  watermelon_sugar_baby: {
    lbs_per_person_season: 5,
    unit_label: "lbs",
    notes: "Space-hungry vine. Each fruit is 6\u201310 lbs \u2014 1\u20132 per person for the season is realistic. 5 lbs/person keeps the planting to a manageable 1\u20132 plants per family of 4."
  },
  bitter_melon: {
    lbs_per_person_season: 4,
    unit_label: "lbs",
    notes: "Cultural staple in SE Asian households; lower general demand"
  },
  // ─── Flowers ─────────────────────────────────────────────────────────────
  // Flowers are measured in stems/week × season length, not by weight.
  // The calculator will use stems_per_week × weeks_season instead of lbs.
  sunflower_holiday: {
    lbs_per_person_season: null,
    unit_label: "bouquets",
    stems_per_week: 3,
    weeks_season: 8,
    notes: "Succession planting recommended for continuous harvest"
  },
  zinnia_benary_giant: {
    lbs_per_person_season: null,
    unit_label: "bouquets",
    stems_per_week: 10,
    weeks_season: 12,
    notes: "Prolific; pinch early for more stems"
  },
  snapdragon_rocket: {
    lbs_per_person_season: null,
    unit_label: "bouquets",
    stems_per_week: 6,
    weeks_season: 10,
    notes: "Cool-season; succession for spring and fall harvests"
  },
  calendula_erfurter: {
    lbs_per_person_season: null,
    unit_label: "bouquets",
    stems_per_week: 8,
    weeks_season: 14,
    notes: "Edible and medicinal; long season"
  },
  statice_QIS: {
    lbs_per_person_season: null,
    unit_label: "bouquets",
    stems_per_week: 5,
    weeks_season: 10,
    notes: "Dried flower; low-maintenance"
  },
  strawflower_apricot: {
    lbs_per_person_season: null,
    unit_label: "bouquets",
    stems_per_week: 6,
    weeks_season: 12,
    notes: "Everlasting; great for dried arrangements"
  },
  lisianthus_echo: {
    lbs_per_person_season: null,
    unit_label: "bouquets",
    stems_per_week: 3,
    weeks_season: 8,
    notes: "Slow-growing premium cut flower; higher value per stem"
  },
  marigold_french: {
    lbs_per_person_season: null,
    unit_label: "bouquets",
    stems_per_week: 10,
    weeks_season: 16,
    notes: "Also a companion plant; dual purpose"
  },
  nasturtium_jewel: {
    lbs_per_person_season: 1,
    // edible petals — give lbs for salad use
    unit_label: "lbs",
    stems_per_week: 8,
    weeks_season: 14,
    notes: "Edible petals and leaves; both weight and bouquet metrics apply"
  },
  // ─── Specialty ───────────────────────────────────────────────────────────
  amaranth_grain: {
    lbs_per_person_season: 3,
    unit_label: "lbs",
    notes: "Grain crop; also edible greens when young"
  },
  quinoa_brightest: {
    lbs_per_person_season: 5,
    unit_label: "lbs",
    notes: "Grain substitute; 5 lbs \u2248 3\u20134 months of weekly use"
  },
  corn_sweet_peaches: {
    lbs_per_person_season: 8,
    unit_label: "lbs",
    notes: "~12\u201316 ears per person per season (each ear ~0.5 lb of kernels). Space-hungry but worth it for the fresh-off-the-stalk experience."
  },
  asparagus_millennium: {
    lbs_per_person_season: 5,
    unit_label: "lbs",
    notes: "Perennial; 3-yr establishment. Once producing, 1 year = ~5 lbs/person"
  },
  artichoke_imperial: {
    lbs_per_person_season: 5,
    unit_label: "lbs",
    notes: "\u2248 10\u201312 heads per person; perennial in mild climates"
  },
  celery_utah: {
    lbs_per_person_season: 4,
    unit_label: "lbs",
    notes: "Mostly used diced in cooking rather than as a snack vegetable. 4 lbs/person covers regular use without a celery-intensive household."
  },
  okra_clemson: {
    lbs_per_person_season: 4,
    unit_label: "lbs",
    notes: "Prolific in heat; 1\u20132 plants per person can easily yield 4 lbs. Freezes well for Southern dishes."
  },
  rhubarb_victoria: {
    lbs_per_person_season: 4,
    unit_label: "lbs",
    notes: "Pies and jam; perennial. 4 lbs = a lot of pie"
  },
  // ─── Cover Crops (excluded — no consumption target) ──────────────────────
  cover_crop_rye_vetch: { lbs_per_person_season: null, unit_label: null, notes: "Soil improvement only" },
  cover_crop_buckwheat: { lbs_per_person_season: null, unit_label: null, notes: "Soil improvement only" },
  cover_crop_clover: { lbs_per_person_season: null, unit_label: null, notes: "Soil improvement only" },
  cover_crop_oats: { lbs_per_person_season: null, unit_label: null, notes: "Soil improvement only" },
  // ─── Greens (variety proxies) ─────────────────────────────────────────────
  // All proxy to nearest same-category archetype. Marked [est.] in notes.
  lettuce_butterhead: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Same as lettuce_mix. Boston-type: cut-and-come-again, slightly firmer head." },
  lettuce_bibb: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Same as lettuce_mix. Soft buttery leaf; very similar harvest pattern." },
  lettuce_oakleaf_green: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Same as lettuce_mix. Loose-leaf type; highly productive cut-and-come-again." },
  lettuce_oakleaf_red: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Same as lettuce_mix. Red oakleaf; identical harvest method to green." },
  lettuce_romaine_red: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Same as lettuce_mix. Romaine type; slightly longer in-ground before harvest." },
  lettuce_little_gem: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Smaller heads than iceberg; 12\u201314 heads/person is typical. 4 lbs proxy." },
  lettuce_lolla_rossa: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Same as lettuce_mix. Frilly red leaf; popular cut-and-come-again type." },
  lettuce_flashy_trout: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Same as lettuce_mix. Speckled heirloom; same harvest pattern as salanova." },
  lettuce_iceberg: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Slightly heavier head than loose-leaf types; most households eat more iceberg." },
  lettuce_deer_tongue: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Same as lettuce_mix. Open-pollinated heirloom; standard loose-leaf yield." },
  amaranth_greens: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Similar to chard; cook down significantly. 3 lbs/person for a side-dish frequency of ~2\xD7/month." },
  orach_red: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Similar to spinach/chard; cooked or raw, mild volume crop." },
  new_zealand_spinach: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Same as spinach_space. Heat-tolerant spinach substitute; identical use pattern." },
  malabar_spinach: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Same as spinach_space. Tropical climbing spinach; cooked like regular spinach." },
  claytonia: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Small cold-season salad green; similar use pattern to mache." },
  dandelion_greens: { lbs_per_person_season: 1.5, unit_label: "lbs", notes: "[est.] Bitter accent green; lower volume than neutral greens." },
  chicory_catalogna: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Similar to radicchio/endive; bitter chicory for salads and braising." },
  komatsuna: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Japanese mustard spinach; similar to pac choi / tatsoi use." },
  perpetual_spinach: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Chard relative; cut outer stalks, same pattern as chard_rainbow." },
  // ─── Brassica (variety proxies) ───────────────────────────────────────────
  pac_choi_green: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Same as pac_choi_joi. Green Boy cultivar; identical use in stir-fry." },
  yu_choy: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Similar to pac choi; flowering greens harvested young. 4 lbs/person." },
  gai_lan: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Chinese broccoli; similar use and yield pattern to yu choy." },
  kohlrabi_white_vienna: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Same as kohlrabi_kolibri. White Vienna is the standard open-pollinated equivalent." },
  // ─── Nightshade (tomato variety proxies) ──────────────────────────────────
  // All slicing/paste/heirloom tomatoes proxy to beefsteak (15 lbs/person).
  // Cherry/grape tomatoes proxy to sungold (6 lbs/person).
  tomato_roma: { lbs_per_person_season: 15, unit_label: "lbs", notes: "[est.] Paste tomato. Same target as beefsteak but typically canned; 15 lbs/person. Double if preserving heavily." },
  tomato_san_marzano: { lbs_per_person_season: 15, unit_label: "lbs", notes: "[est.] Premium paste tomato; same 15 lbs/person canning/sauce target as roma." },
  tomato_amish_paste: { lbs_per_person_season: 15, unit_label: "lbs", notes: "[est.] Large paste type; same canning target as roma/san marzano." },
  tomato_cherokee_purple: { lbs_per_person_season: 15, unit_label: "lbs", notes: "[est.] Heirloom slicer. Same 15 lbs/person as beefsteak for fresh summer eating." },
  tomato_yellow_brandywine: { lbs_per_person_season: 15, unit_label: "lbs", notes: "[est.] Heirloom slicer. Same as beefsteak; yellow colour variation only." },
  tomato_green_zebra: { lbs_per_person_season: 12, unit_label: "lbs", notes: "[est.] Specialty heirloom; slightly lower volume as accent slicer. 12 lbs/person." },
  tomato_black_krim: { lbs_per_person_season: 15, unit_label: "lbs", notes: "[est.] Russian heirloom slicer. Same as beefsteak." },
  tomato_mortgage_lifter: { lbs_per_person_season: 15, unit_label: "lbs", notes: "[est.] Giant slicer. Same 15 lbs/person as beefsteak; 1\u20132 plants per person." },
  tomato_celebrity: { lbs_per_person_season: 15, unit_label: "lbs", notes: "[est.] Disease-resistant hybrid slicer. Same target as beefsteak." },
  tomato_early_girl: { lbs_per_person_season: 15, unit_label: "lbs", notes: "[est.] Early slicer. Same 15 lbs/person; shorter season may yield slightly less." },
  tomato_yellow_pear: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Cherry/pear type. Same as sungold; snacking tomato 6 lbs/person." },
  tomato_black_cherry: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Cherry type. Same as sungold; 1 plant per person at 6 lbs/person." },
  tomato_juliet: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Grape/paste hybrid; very prolific. Slightly higher than sungold at 8 lbs/person." },
  tomato_brads_atomic_grape: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Novelty striped grape/cherry tomato. Same as sungold at 6 lbs/person." },
  tomato_large_red_cherry: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Standard cherry type. Same as sungold at 6 lbs/person." },
  // ─── Nightshade (heirloom slicer proxies — 15 lbs/person) ────────────────
  tomato_beefmaster: { lbs_per_person_season: 15, unit_label: "lbs", notes: "[est.] Large hybrid slicer. Same target as beefsteak; 1\u20132 plants per person." },
  tomato_better_boy: { lbs_per_person_season: 15, unit_label: "lbs", notes: "[est.] Classic hybrid slicer. Same 15 lbs/person as beefsteak." },
  tomato_big_boy: { lbs_per_person_season: 15, unit_label: "lbs", notes: "[est.] Classic large slicer. Same as beefsteak at 15 lbs/person." },
  tomato_brandywine: { lbs_per_person_season: 15, unit_label: "lbs", notes: "[est.] Heirloom slicer. Same as beefsteak; classic summer eating tomato." },
  tomato_costoluto_genovese: { lbs_per_person_season: 15, unit_label: "lbs", notes: "[est.] Italian ribbed heirloom slicer. Same 15 lbs/person as beefsteak." },
  tomato_delicious: { lbs_per_person_season: 15, unit_label: "lbs", notes: "[est.] Giant heirloom slicer (record-holder type). Same as beefsteak." },
  tomato_german_johnson: { lbs_per_person_season: 15, unit_label: "lbs", notes: "[est.] Southern heirloom slicer. Same 15 lbs/person as beefsteak." },
  tomato_indigo_rose: { lbs_per_person_season: 12, unit_label: "lbs", notes: "[est.] Small-medium anthocyanin tomato. Slightly lower as an accent variety; 12 lbs/person." },
  tomato_kelloggs_breakfast: { lbs_per_person_season: 15, unit_label: "lbs", notes: "[est.] Orange heirloom slicer; large fruited. Same as beefsteak at 15 lbs/person." },
  tomato_lemon_boy: { lbs_per_person_season: 15, unit_label: "lbs", notes: "[est.] Yellow hybrid slicer. Same target as beefsteak; low-acid." },
  tomato_mr_stripey: { lbs_per_person_season: 15, unit_label: "lbs", notes: "[est.] Striped heirloom slicer. Same 15 lbs/person as beefsteak." },
  tomato_oxheart: { lbs_per_person_season: 15, unit_label: "lbs", notes: "[est.] Heart-shaped heirloom slicer. Same as beefsteak; very meaty, low seed." },
  tomato_paul_robeson: { lbs_per_person_season: 15, unit_label: "lbs", notes: "[est.] Russian dark heirloom slicer. Same 15 lbs/person as beefsteak." },
  tomato_pineapple: { lbs_per_person_season: 15, unit_label: "lbs", notes: "[est.] Bicolor heirloom slicer. Large fruited; same as beefsteak at 15 lbs/person." },
  tomato_rose_de_berne: { lbs_per_person_season: 12, unit_label: "lbs", notes: "[est.] Swiss heirloom; smaller than beefsteak. 12 lbs/person." },
  tomato_rutgers: { lbs_per_person_season: 15, unit_label: "lbs", notes: "[est.] Classic NJ slicer/canner. Same target as beefsteak." },
  tomato_chocolate_stripes: { lbs_per_person_season: 12, unit_label: "lbs", notes: "[est.] Heirloom accent slicer; medium-sized. 12 lbs/person." },
  tomato_black_sea_man: { lbs_per_person_season: 15, unit_label: "lbs", notes: "[est.] Russian black heirloom slicer. Same as beefsteak at 15 lbs/person." },
  tomato_hillbilly: { lbs_per_person_season: 15, unit_label: "lbs", notes: "[est.] Bicolor heirloom; very large fruit. Same as beefsteak at 15 lbs/person." },
  tomato_amana_orange: { lbs_per_person_season: 15, unit_label: "lbs", notes: "[est.] Giant orange heirloom slicer. Same as beefsteak; low-acid." },
  tomato_great_white: { lbs_per_person_season: 15, unit_label: "lbs", notes: "[est.] Large white/cream heirloom slicer. Same 15 lbs/person as beefsteak." },
  tomato_japanese_black_trifele: { lbs_per_person_season: 12, unit_label: "lbs", notes: "[est.] Pear-shaped black heirloom; medium fruited. 12 lbs/person." },
  tomato_carmello: { lbs_per_person_season: 15, unit_label: "lbs", notes: "[est.] French hybrid slicer; restaurant standard. Same as beefsteak." },
  tomato_jersey_boy: { lbs_per_person_season: 15, unit_label: "lbs", notes: "[est.] Disease-resistant slicer. Same as beefsteak at 15 lbs/person." },
  tomato_gold_medal: { lbs_per_person_season: 15, unit_label: "lbs", notes: "[est.] Bicolor heirloom slicer. Large fruited; same as beefsteak." },
  // ─── Nightshade (cherry/small tomato proxies — 6 lbs/person) ─────────────
  // These are small-fruited types whose crop IDs lack keyword cherry/grape/pear.
  tomato_campari: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Cocktail/campari tomato; small cluster type. Same as sungold at 6 lbs/person." },
  tomato_sun_sugar: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Orange cherry type; super sweet. Same as sungold at 6 lbs/person." },
  tomato_sweet_million: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Classic prolific cherry. Same as sungold at 6 lbs/person." },
  tomato_isis_candy: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Bicolor cherry type. Same as sungold at 6 lbs/person." },
  tomato_super_sweet_100: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Classic red cherry; very prolific. Same as sungold at 6 lbs/person." },
  tomato_garden_peach: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Fuzzy-skinned small heirloom cherry type. Same as sungold at 6 lbs/person." },
  tomato_orange_wellington: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Small orange cluster type. Same as sungold at 6 lbs/person." },
  tomato_principe_borghese: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Italian drying/cherry hybrid; small fruited. 6 lbs/person." },
  tomato_kumato: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Small-medium dark cocktail tomato (~2\u20133 oz fruit). 6 lbs/person." },
  // ─── Nightshade (pepper variety proxies) ──────────────────────────────────
  // Sweet peppers proxy to pepper_sweet (6 lbs/person).
  // Hot peppers proxy to pepper_jalapeño (3 lbs) or lower for extreme heat.
  pepper_banana: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Sweet banana pepper. Same as pepper_sweet; used in salads and pickling." },
  pepper_shishito: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Blistered as appetizer; 4 lbs/person is generous for this specialty use." },
  pepper_padron: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Spanish tapas pepper. Same use pattern as shishito; 4 lbs/person." },
  pepper_cubanelle: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Frying pepper; between sweet and specialty. 5 lbs/person." },
  pepper_mini_sweet: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Lunchbox peppers; snacking use. 5 lbs/person for regular snacking." },
  pepper_chocolate_bell: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Same as pepper_sweet; chocolate/brown bell variety." },
  pepper_pepperoncini: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Pickling pepper; similar to jalape\xF1o volume for pickling use." },
  pepper_anaheim: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Mild roasting pepper; between sweet and hot at 4 lbs/person." },
  pepper_poblano: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Mild to medium; used stuffed (chiles rellenos). 4 lbs/person." },
  pepper_serrano: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Hotter than jalape\xF1o; 2 lbs/person is a substantial spicy supply." },
  pepper_cayenne: { lbs_per_person_season: 1.5, unit_label: "lbs", notes: "[est.] Dried for spice; 1.5 lbs fresh = significant dried cayenne supply." },
  pepper_ghost: { lbs_per_person_season: 0.5, unit_label: "lbs", notes: "[est.] Extremely hot; tiny amounts used. 0.5 lbs/person is a large supply." },
  pepper_fresno: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Similar heat to jalape\xF1o; fresh and pickled. 2 lbs/person." },
  pepper_aji_amarillo: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Peruvian cuisine staple; moderate heat. 2 lbs/person for authentic cooking." },
  pepper_thai_bird: { lbs_per_person_season: 0.5, unit_label: "lbs", notes: "[est.] Very hot, tiny fruit; 0.5 lbs is a huge supply for SE Asian cooking." },
  // ─── Nightshade (eggplant variety proxies) ────────────────────────────────
  eggplant_thai: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Thai eggplant; used in curries. Similar target to ichiban at 5 lbs/person." },
  eggplant_white: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Same as eggplant_ichiban. White variety; same use patterns and yield." },
  // ─── Cucurbit (squash variety proxies) ────────────────────────────────────
  squash_acorn: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Winter squash. Same as delicata_squash; 2\u20133 medium fruits per person." },
  squash_red_kuri: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Winter squash. Similar to kabocha; dense orange flesh, 5 lbs/person." },
  squash_blue_hubbard: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Large storage squash. Same as butternut; 8 lbs/person through winter." },
  squash_spaghetti: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Pasta substitute; 6 lbs/person = 3\u20134 medium fruits for regular use." },
  squash_sweet_dumpling: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Individual serving squash; same as delicata. 4 lbs/person = 4\u20136 fruits." },
  squash_sugar_pie_pumpkin: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Pie pumpkin. Same as pumpkin_jack; baking use 5 lbs/person." },
  squash_cinderella: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Large ornamental/cook pumpkin. 6 lbs/person covers autumn cooking." },
  squash_delicata_new: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Same as delicata_squash. Cornell Bush variety; identical use pattern." },
  squash_butternut_new: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Same as butternut_squash. M\xE9tis variety; same storage and cooking target." },
  squash_kabocha_new: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Same as kabocha_squash. Cha-cha variety; identical dense flesh and use." },
  squash_round_zucchini: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Same family as zucchini. Eight Ball; slightly lower yield than traditional zucchini." },
  squash_yellow_crookneck: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Summer squash. Similar to pattypan; 5 lbs/person for regular summer use." },
  squash_tromboncino: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Italian climbing zucchini; prolific. 6 lbs/person on a trellis." },
  squash_lemon: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Small lemon-shaped summer squash. 4 lbs/person; similar to pattypan." },
  squash_cousa: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Middle Eastern summer squash; same zucchini-family target." },
  // ─── Cucurbit (cucumber variety proxies) ──────────────────────────────────
  cucumber_lemon: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Same as cucumber_marketmore. Round yellow type; eaten fresh like slicers." },
  cucumber_armenian: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Same as cucumber_marketmore. Light cuke; prolific vine like standard slicers." },
  cucumber_english: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] English/burpless cucumber. Same 6 lbs/person as marketmore." },
  cucumber_persian: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Mini cucumber; prolific. 5 lbs/person for snacking." },
  cucumber_boston_pickling: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Pickling variety; higher target (8 lbs) since most goes to jars." },
  cucumber_japanese: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Thin-skinned Asian cucumber; same fresh eating target as marketmore." },
  cucumber_crystal_apple: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Heirloom novelty type; snacking. 5 lbs/person." },
  // ─── Cucurbit (melon variety proxies) ────────────────────────────────────
  melon_honeydew: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Same as cantaloupe_ambrosia. 5 lbs/person = 1\u20132 melons per person." },
  melon_honeydew_orange: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Same as honeydew. Orange-flesh variety; same size and yield." },
  melon_galia: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Netted melon similar to cantaloupe in size. 5 lbs/person." },
  melon_canary: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Yellow melon; same cantaloupe proxy at 5 lbs/person." },
  melon_charentais: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] French cantaloupe type; small fruit ~2 lbs each. 5 lbs/person = 2\u20133 melons." },
  melon_hales_best: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Cantaloupe variety. Same as cantaloupe_ambrosia at 5 lbs/person." },
  melon_crenshaw: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Large oblong melon. 5 lbs/person; 1 fruit per person is typical." },
  watermelon_moon_stars: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Heirloom watermelon. Same as watermelon_sugar_baby; vining type; 1 fruit/person." },
  watermelon_yellow_doll: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Icebox yellow-flesh watermelon. Same as sugar baby; small fruit target." },
  // ─── Herb (variety proxies) ───────────────────────────────────────────────
  basil_thai: { lbs_per_person_season: 1.5, unit_label: "lbs", notes: "[est.] Same family as basil_genovese but used in smaller quantities in SE Asian cooking." },
  basil_purple: { lbs_per_person_season: 1.5, unit_label: "lbs", notes: "[est.] Ornamental and culinary; same use patterns as basil_genovese at slightly lower qty." },
  basil_lemon: { lbs_per_person_season: 1, unit_label: "lbs", notes: "[est.] Specialty/flavoured basil; accent use. 1 lb/person is generous." },
  cilantro_slow_bolt: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Same as cilantro_santo; slow-bolt cultivar, identical consumption target." },
  vietnamese_coriander: { lbs_per_person_season: 1, unit_label: "lbs", notes: "[est.] Specialty herb for pho and SE Asian dishes; accent volume. 1 lb/person." },
  culantro: { lbs_per_person_season: 1, unit_label: "lbs", notes: "[est.] Tropical cilantro relative; very intense, used in small amounts." },
  mint_apple: { lbs_per_person_season: 0.5, unit_label: "lbs", notes: "[est.] Milder mint; accent use in drinks and desserts. 0.5 lbs/person." },
  korean_mint: { lbs_per_person_season: 0.5, unit_label: "lbs", notes: "[est.] Anise-mint flavour; specialty tea herb. Very low volume needed." },
  lemon_verbena: { lbs_per_person_season: 0.3, unit_label: "lbs", notes: "[est.] Strong citrus-lemon flavour; used in tiny amounts for tea and cocktails." },
  lemon_thyme: { lbs_per_person_season: 0.5, unit_label: "lbs", notes: "[est.] Same as thyme_english. Lemon-scented variety; same cooking volume." },
  caraway_standard: { lbs_per_person_season: 0.5, unit_label: "lbs", notes: "[est.] Seed herb for bread and sauerkraut; small volume needed." },
  fenugreek_standard: { lbs_per_person_season: 0.5, unit_label: "lbs", notes: "[est.] Seeds for Indian cooking; 0.5 lbs is 6+ months of use for most households." },
  marjoram_standard: { lbs_per_person_season: 0.3, unit_label: "lbs", notes: "[est.] Similar to oregano; even more delicate. 0.3 lbs/person." },
  summer_savory: { lbs_per_person_season: 0.3, unit_label: "lbs", notes: "[est.] Bean herb; similar to thyme/oregano use. Very low volume." },
  winter_savory: { lbs_per_person_season: 0.3, unit_label: "lbs", notes: "[est.] Perennial savory; same as summer savory. Perennial, very tiny amounts needed." },
  borage_standard: { lbs_per_person_season: 0.5, unit_label: "lbs", notes: "[est.] Flowers used in salads and cocktails; leaves sparingly. 0.5 lbs/person." },
  lovage_standard: { lbs_per_person_season: 0.5, unit_label: "lbs", notes: "[est.] Celery-flavoured herb; strong taste limits volume to 0.5 lbs/person." },
  stevia_standard: { lbs_per_person_season: 0.3, unit_label: "lbs", notes: "[est.] Natural sweetener; tiny amounts used per serving. 0.3 lbs is a large supply." },
  epazote_standard: { lbs_per_person_season: 0.3, unit_label: "lbs", notes: "[est.] Mexican herb for beans; very pungent, small quantities used." },
  echinacea_purpurea: { lbs_per_person_season: 0.5, unit_label: "lbs", notes: "[est.] Medicinal herb; dried for tea and tinctures. Low-volume crop." },
  ashwagandha_standard: { lbs_per_person_season: 0.5, unit_label: "lbs", notes: "[est.] Medicinal/adaptogen root; small amounts used. 0.5 lbs/person dried root." },
  // ─── Flowers (variety proxies) ────────────────────────────────────────────
  dahlia_dinner_plate: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 4, weeks_season: 12, notes: "[est.] Large dinner-plate heads; fewer stems per week (~4) but stunning impact." },
  ranunculus_standard: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 8, weeks_season: 8, notes: "[est.] Spring specialty cut flower; shorter season than zinnias." },
  anemone_standard: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 6, weeks_season: 8, notes: "[est.] Spring cut flower; similar to ranunculus in season length." },
  sweet_pea_standard: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 10, weeks_season: 8, notes: "[est.] Fragrant cool-season climber; prolific but short spring window." },
  delphinium_standard: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 4, weeks_season: 8, notes: "[est.] Tall statement flower; lower stem count, high visual impact." },
  larkspur_giant: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 8, weeks_season: 8, notes: "[est.] Cool-season direct sow; similar to snapdragon in stem yield." },
  foxglove_standard: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 4, weeks_season: 8, notes: "[est.] Tall biennial spires; grown as annual. 4 stems/week is realistic." },
  cosmos_bipinnatus: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 12, weeks_season: 14, notes: "[est.] Very prolific self-sowing annual; one of the best volume flowers." },
  cosmos_sulphureus: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 10, weeks_season: 12, notes: "[est.] Semi-double orange cosmos; slightly less prolific than bipinnatus." },
  mexican_sunflower: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 6, weeks_season: 10, notes: "[est.] Tithonia; branching type like zinnias but slower. 6 stems/week." },
  bachelor_button: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 10, weeks_season: 10, notes: "[est.] Cool-season annual; prolific spring producer." },
  scabiosa_pincushion: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 6, weeks_season: 10, notes: "[est.] Cottage garden staple; moderate stem yield." },
  rudbeckia_standard: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 8, weeks_season: 10, notes: "[est.] Black-eyed Susan; prolific perennial in second year." },
  celosia_cockscomb: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 6, weeks_season: 12, notes: "[est.] Dried and fresh; cockscomb type is one stem per plant." },
  celosia_plume: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 8, weeks_season: 12, notes: "[est.] Plume celosia; more stems per plant than cockscomb type." },
  globe_amaranth: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 8, weeks_season: 14, notes: "[est.] Dried everlasting; very long season, easy to grow." },
  liatris_spicata: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 4, weeks_season: 6, notes: "[est.] Corm-grown; shorter harvest window than annuals." },
  statice_sinuata: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 5, weeks_season: 10, notes: "[est.] Same as statice_QIS; sinuata series, identical dried arrangement use." },
  // ─── Grains ───────────────────────────────────────────────────────────────
  wheat_hard_red: { lbs_per_person_season: 10, unit_label: "lbs", notes: "[est.] Home millers: 10 lbs/person of whole wheat = ~8 lbs flour; ~1 loaf/week for 4 months." },
  spelt_standard: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Ancient wheat relative; same baking use as hard red wheat at slightly lower qty." },
  einkorn_standard: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Small heritage grain; specialty baking. 6 lbs/person is a good experimental supply." },
  barley_hulless: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Pearl/pot barley for soups. 5 lbs/person = 3\u20134 months of weekly soups." },
  oats_naked: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Rolled or whole for oatmeal; 8 lbs/person = daily breakfast for ~1 month." },
  corn_glass_gem: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Ornamental/flour corn. 4 lbs/person for cornmeal or decorative use." },
  corn_bloody_butcher: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Heritage dent corn for polenta/flour. Same as glass gem at 4 lbs/person." },
  popcorn_robust: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Dried for popping; 3 lbs/person = a lot of movie nights over the year." },
  sorghum_sweet: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Grain and syrup use; 5 lbs/person for specialty household." },
  pearl_millet: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Gluten-free ancient grain; 4 lbs/person for regular use." },
  teff_standard: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Tiny Ethiopian grain; 3 lbs/person is a large supply for injera baking." },
  buckwheat_grain: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Groats for porridge and flour; 4 lbs/person for regular cooking." },
  // ─── Fruits & Berries ─────────────────────────────────────────────────────
  strawberry_seascape: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Everbearing strawberry; 5 lbs/person from a 4-ft row. Fewer than June-bearing in peak but stretch over season." },
  strawberry_alpine: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Small alpine berries; high flavour, low volume. 2 lbs/person from a dedicated border." },
  raspberry_everbearing: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Heritage everbearing; two flushes per year. 5 lbs/person is a realistic pick." },
  blackberry_thornless: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Thornless canes are prolific; 6 lbs/person in a full-season planting." },
  elderberry_standard: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Syrup and cordial use; 3 lbs/person raw = substantial medicine cabinet supply." },
  honeyberry_standard: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Early-season blueberry relative; shorter picking window, 2 lbs/person." },
  currant_red: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Jelly and fresh use; 3 lbs/person from a mature bush is realistic." },
  currant_black: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Same as red currant. Higher tannins, often for jam/cordials." },
  aronia_chokeberry: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Antioxidant berry for juicing; 3 lbs/person. Rarely eaten fresh." },
  goji_berry: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Dried superfood berry; 2 lbs fresh = ~0.5 lbs dried. Health-focused households." },
  // ─── Specialty ────────────────────────────────────────────────────────────
  artichoke_violetto: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Same as artichoke_imperial. Purple Italian variety; identical yield/use pattern." },
  asparagus_purple: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Same as asparagus_millennium. Purple Passion; same yield after 3-yr establishment." },
  asparagus_mary_washington: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Classic asparagus variety. Same 5 lbs/person as millennium." },
  luffa_gourd: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Culinary when young; also dried as a sponge. 2 lbs/person for edible-stage harvest." },
  ginger_rhizome: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Fresh ginger for cooking; 2 lbs/person covers a very ginger-forward household." },
  turmeric_standard: { lbs_per_person_season: 1, unit_label: "lbs", notes: "[est.] Spice rhizome; 1 lb fresh = significant dried turmeric supply." },
  lemongrass_standard: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Stalks for SE Asian cooking and tea. 2 lbs/person for active SE Asian cooking." },
  okra_red: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Same as okra_clemson. Red Burgundy variety; identical yield and use." },
  celery_par_cel: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Cutting celery (leaf type). Lower yield per plant but used as an herb/garnish." },
  corn_sweet_silver_queen: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Same as corn_sweet_peaches. Silver Queen: classic white sweet corn, same 12\u201316 ears/person." },
  // ─── Legume (bean & pea variety proxies) ─────────────────────────────────
  bean_pole_kentucky_wonder: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Same as beans_green_bush. Prolific climbing producer; same fresh eating target." },
  bean_pole_rattlesnake: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Same as beans_green_bush. Heirloom pole bean; similar yield and snap-bean use." },
  bean_dragon_tongue: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Wax/snap hybrid. 6 lbs/person; similar to haricot vert in use and yield." },
  bean_yard_long: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Asian long bean; cooked in curries and stir-fries. 6 lbs/person." },
  bean_lima_henderson: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Baby lima bean. 5 lbs/person shelled \u2014 freeze well for year-round use." },
  bean_lima_fordhook: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Large-seeded lima. Same 5 lbs/person as Henderson; slightly lower pod count." },
  bean_black: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Dry bean for soups and tacos. 6 lbs/person dried = ~1 pot of beans per week." },
  bean_pinto: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Most-consumed dry bean in the US. 6 lbs/person for regular use." },
  bean_kidney: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Dry bean for chili and stews. 5 lbs/person dried." },
  bean_cannellini: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Italian white bean; soups and minestrone. 5 lbs/person." },
  bean_navy: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Baked beans; 5 lbs/person dried = a large canning batch." },
  bean_haricot_vert: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] French filet bean. Same as beans_green_bush but harvested young and thin." },
  bean_yellow_wax: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Same as beans_green_bush. Wax bean; identical use as a snap bean." },
  bean_purple_wax: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Purple snap bean (turns green when cooked). Same target as yellow wax." },
  snow_pea_mammoth: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Flat-pod snow pea; stir-fry use. Same as peas_sugar_snap at 4 lbs/person." },
  chickpea_standard: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Hummus and roasting; 5 lbs/person dried = 6+ months of weekly hummus." },
  lentil_red_chief: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Red lentil for dal and soups. 4 lbs/person dried = regular weekly use." },
  lentil_beluga: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Black beluga lentil; salads and sides. Same 4 lbs/person as red lentil." },
  mung_bean: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Sprouts and cooked dishes; 3 lbs/person dried beans." },
  adzuki_bean: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] East Asian sweet bean for red bean paste; 3 lbs/person." },
  black_eyed_pea: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Southern US staple; same as cowpeas_iron_clay at 5 lbs/person." },
  purple_hull_pea: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Same as black_eyed_pea; Southern field pea, fresh-shelled or dried." },
  pigeon_pea: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Caribbean/Indian cuisine staple; toor dal use. 4 lbs/person." },
  tepary_bean: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Desert dry bean; specialty use. 4 lbs/person." },
  scarlet_runner_bean: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Same as runner_beans. Shelled fresh or dried; ornamental too." },
  hyacinth_bean: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Asian/African bean; young pods eaten fresh. 3 lbs/person." },
  // ─── Root (variety proxies) ───────────────────────────────────────────────
  potato_fingerling: { lbs_per_person_season: 12, unit_label: "lbs", notes: "[est.] Specialty potato. Same as potato_red_norland but smaller yield; 12 lbs/person." },
  potato_purple_majesty: { lbs_per_person_season: 12, unit_label: "lbs", notes: "[est.] Purple-flesh potato. Same planting/yield target as fingerling." },
  potato_russet: { lbs_per_person_season: 18, unit_label: "lbs", notes: "[est.] Baking potato. Slightly higher than red_norland; russets are the most-consumed type." },
  potato_german_butterball: { lbs_per_person_season: 15, unit_label: "lbs", notes: "[est.] Yellow-flesh butter potato. Same as red_norland." },
  watermelon_radish: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Same as radish_french_breakfast. Large daikon-type with pink interior; salads." },
  purple_daikon: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Same as daikon_miyashige. Purple-flesh specialty type; pickling and fresh." },
  black_radish: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Winter storage radish; grated raw or cooked. 3 lbs/person." },
  carrot_cosmic_purple: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Same as carrot_nantes. Purple exterior, orange interior; identical use pattern." },
  carrot_chantenay: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Same as carrot_nantes. Stubby storage type; same 8 lbs/person target." },
  carrot_white: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] White carrot; slightly less common. 6 lbs/person for regular cooking use." },
  beet_golden: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Same as beet_chioggia. Golden variety; non-staining, same use patterns." },
  turnip_purple_top: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Same as turnip_hakurei. Purple Top is the classic storage/roasting turnip." },
  // ─── Tuber (specialty proxies) ────────────────────────────────────────────
  jicama_standard: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Crunchy root for slaws and salsas; 4 lbs/person for regular Mexican cooking." },
  taro_standard: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Staple starch in Pacific/SE Asian cooking; pot/corm harvest once per season." },
  horseradish_standard: { lbs_per_person_season: 1, unit_label: "lbs", notes: "[est.] Condiment root; intense flavour. 1 lb/person is generous for a whole season of sauces." },
  burdock_gobo: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Japanese root vegetable; stir-fries and kinpira. 3 lbs/person." },
  scorzonera_standard: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Specialty European root; rare. 2 lbs/person as niche ingredient." },
  oca_standard: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] New Zealand yam; roasted like potatoes. 4 lbs/person for a specialty grower." },
  // ─── Missing crop proxies (added to resolve ⚠️ warnings) ─────────────────
  // Brassica
  chinese_cabbage: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Same as napa_cabbage. Chinese cabbage covers a range of napa/pe-tsai types; identical use for fresh eating and kimchi." },
  kalettes: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Kale \xD7 Brussels sprouts cross; eaten like small Brussels sprouts. 3 lbs/person for seasonal side-dish use." },
  broccoli_raab: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Italian bitter green; saut\xE9ed with garlic. Lower volume than main-head broccoli \u2014 3 lbs/person covers regular use." },
  bok_choy: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Same as pac_choi_joi. Bok choy is the common name for the same crop; stir-fry staple at 6 lbs/person." },
  // Nightshade
  japanese_eggplant: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Same as eggplant_ichiban. Slender Japanese type; miso, stir-fry, tempura. Identical 6 lbs/person target." },
  // Herb — specialty/flavoured basils all proxy to basil_genovese at lower qty
  holy_basil: { lbs_per_person_season: 1, unit_label: "lbs", notes: "[est.] Thai holy basil (tulsi); used in stir-fries and as a medicinal herb. Lower volume than culinary basil \u2014 1 lb/person." },
  cinnamon_basil: { lbs_per_person_season: 0.75, unit_label: "lbs", notes: "[est.] Ornamental/flavoured basil; accent use in desserts and cocktails. 0.75 lbs/person is generous." },
  african_blue_basil: { lbs_per_person_season: 1, unit_label: "lbs", notes: "[est.] Perennial ornamental basil; cut-and-come-again. 1 lb/person for culinary + pollinator use." },
  // Allium — sweet/torpedo onions proxy to onion_candy; walking onion is perennial/accent
  walking_onion: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Perennial multiplier onion; greens used like scallions, bulbils like small shallots. 3 lbs/person covers regular use." },
  torpedo_onion: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Italian red elongated onion; same cooking use as onion_candy. 6 lbs/person for regular raw and cooked use." },
  sweet_onion: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Same as onion_candy. Walla Walla / Vidalia type; most-consumed fresh onion in the US at 8 lbs/person." },
  // ─── Crops added to resolve ⚠️ "No quantity data" warnings ──────────────
  // Tuber — Jerusalem Artichoke (sunchoke) is a tuber/root crop, not a true artichoke
  artichoke_jerusalem: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Sunchoke/Jerusalem artichoke; starchy tuber harvested in fall. 5 lbs/person for soups and roasting. Perennial \u2014 plant once, harvest yearly." },
  // Brassica — Nine Star Broccoli is a perennial multi-heading type; lower yield target than annual
  nine_star_broccoli: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Perennial broccoli; produces many small florets over multiple seasons rather than one large head. 3 lbs/person for regular use." },
  // Brassica — Perennial Kale proxies to kale_red_russian at same quantity
  perennial_kale: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Proxied from kale_red_russian. Cut-and-come-again perennial; same seasonal harvest target as annual kale." },
  // Allium — Rocambole Garlic is a hardneck variety; identical consumption to garlic_music
  rocambole_garlic: { lbs_per_person_season: 1.5, unit_label: "lbs", notes: "[est.] Proxied from garlic_music. Hardneck rocambole type; same cooking use and seasonal quantity as other culinary garlics." },
  // Herb — Lime Basil is a flavoured specialty basil; same accent-use pattern as other sweet basils
  lime_basil: { lbs_per_person_season: 0.75, unit_label: "lbs", notes: "[est.] Citrus-scented basil; used in desserts, cocktails, and SE Asian cuisine. Same accent-quantity as cinnamon_basil." },
  // ─── Herbs — medicinal & specialty (all [est.]) ──────────────────────────
  anise_hyssop: { lbs_per_person_season: 0.5, unit_label: "lbs", notes: "[est.] Culinary/medicinal anise-mint; tea and baking. 0.5 lbs/person." },
  ginseng: { lbs_per_person_season: 0.3, unit_label: "lbs", notes: "[est.] Slow medicinal root; dried. 0.3 lbs/person." },
  goldenseal: { lbs_per_person_season: 0.2, unit_label: "lbs", notes: "[est.] Rare medicinal root; very small dried harvest. 0.2 lbs/person." },
  hyssop: { lbs_per_person_season: 0.3, unit_label: "lbs", notes: "[est.] Biblical herb for tea and seasoning. 0.3 lbs/person." },
  mountain_mint: { lbs_per_person_season: 0.5, unit_label: "lbs", notes: "[est.] Intense native mint; tea and pollinator. 0.5 lbs/person." },
  rue: { lbs_per_person_season: 0.1, unit_label: "lbs", notes: "[est.] Bitter bitter medicinal accent; tiny amounts. 0.1 lbs/person." },
  saffron_crocus: { lbs_per_person_season: 0.04, unit_label: "lbs", notes: "[est.] ~1g threads/person from 50\u201380 corms. Most labout-intensive crop." },
  salad_burnet: { lbs_per_person_season: 0.5, unit_label: "lbs", notes: "[est.] Cucumber-flavoured garnish herb. 0.5 lbs/person." },
  saltwort: { lbs_per_person_season: 0.3, unit_label: "lbs", notes: "[est.] Coastal herb/vegetable; very small appetite. 0.3 lbs/person." },
  savory: { lbs_per_person_season: 0.3, unit_label: "lbs", notes: "[est.] Bean herb; same as summer_savory. 0.3 lbs/person." },
  shiso: { lbs_per_person_season: 1, unit_label: "lbs", notes: "[est.] Japanese herb for sushi and cooking. 1 lb/person." },
  valerian: { lbs_per_person_season: 0.3, unit_label: "lbs", notes: "[est.] Sleep herb; dried root/aerial. 0.3 lbs/person." },
  catnip: { lbs_per_person_season: 0.3, unit_label: "lbs", notes: "[est.] Tea herb + feline enrichment. 0.3 lbs/person." },
  mexican_mint_marigold: { lbs_per_person_season: 0.3, unit_label: "lbs", notes: "[est.] Tarragon substitute in SW cooking. 0.3 lbs/person." },
  astragalus: { lbs_per_person_season: 0.3, unit_label: "lbs", notes: "[est.] Immune adaptogen root; soup and tincture. 0.3 lbs/person." },
  marshmallow_root: { lbs_per_person_season: 0.5, unit_label: "lbs", notes: "[est.] Mucilaginous root for tea and candy. 0.5 lbs/person." },
  motherwort: { lbs_per_person_season: 0.2, unit_label: "lbs", notes: "[est.] Cardiac herb; very small volume. 0.2 lbs/person." },
  skullcap: { lbs_per_person_season: 0.2, unit_label: "lbs", notes: "[est.] Nervine herb; dried for tea. 0.2 lbs/person." },
  comfrey: { lbs_per_person_season: 0.5, unit_label: "lbs", notes: "[est.] Medicinal leaf; poultices and compost tea. 0.5 lbs/person." },
  wormwood: { lbs_per_person_season: 0.1, unit_label: "lbs", notes: "[est.] Very bitter; absinthe and medicinal. Tiny quantities only." },
  elecampane: { lbs_per_person_season: 0.3, unit_label: "lbs", notes: "[est.] Respiratory root; dried and tinctured. 0.3 lbs/person." },
  milk_thistle: { lbs_per_person_season: 0.3, unit_label: "lbs", notes: "[est.] Liver-tonic seeds; ground for supplementation. 0.3 lbs/person." },
  passionflower: { lbs_per_person_season: 0.3, unit_label: "lbs", notes: "[est.] Calming tea herb; aerial parts dried. 0.3 lbs/person." },
  tulsi: { lbs_per_person_season: 0.5, unit_label: "lbs", notes: "[est.] Holy basil; daily Ayurvedic tea. 0.5 lbs/person dried." },
  shungiku: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Chrysanthemum greens; Japanese hot pot staple. 2 lbs/person." },
  pineapple_sage: { lbs_per_person_season: 0.3, unit_label: "lbs", notes: "[est.] Fruity sage for tea and desserts. 0.3 lbs/person." },
  clary_sage: { lbs_per_person_season: 0.2, unit_label: "lbs", notes: "[est.] Medicinal and aromatic; small quantities. 0.2 lbs/person." },
  black_sage: { lbs_per_person_season: 0.2, unit_label: "lbs", notes: "[est.] Smudge and medicinal; very small volume. 0.2 lbs/person." },
  roman_chamomile: { lbs_per_person_season: 0.3, unit_label: "lbs", notes: "[est.] Same as chamomile_german; perennial form. 0.3 lbs/person." },
  agastache: { lbs_per_person_season: 0.5, unit_label: "lbs", notes: "[est.] Anise-mint; tea and pollinator. 0.5 lbs/person dried." },
  bergamot: { lbs_per_person_season: 0.5, unit_label: "lbs", notes: "[est.] Bee balm; tea and culinary. 0.5 lbs/person." },
  blue_vervain: { lbs_per_person_season: 0.2, unit_label: "lbs", notes: "[est.] Nervine herb; very small volume. 0.2 lbs/person." },
  licorice_root: { lbs_per_person_season: 0.3, unit_label: "lbs", notes: "[est.] Sweet medicinal root for tea. 0.3 lbs/person." },
  spilanthes: { lbs_per_person_season: 0.2, unit_label: "lbs", notes: "[est.] Toothache plant; tincture. 0.2 lbs/person." },
  wood_sorrel: { lbs_per_person_season: 0.5, unit_label: "lbs", notes: "[est.] Lemony edible wild plant; salad accent. 0.5 lbs/person." },
  wood_betony: { lbs_per_person_season: 0.2, unit_label: "lbs", notes: "[est.] Nervine; tea and tincture. 0.2 lbs/person." },
  sweet_cicely: { lbs_per_person_season: 0.5, unit_label: "lbs", notes: "[est.] Anise herb for desserts; perennial. 0.5 lbs/person." },
  ground_elder: { lbs_per_person_season: 1, unit_label: "lbs", notes: "[est.] Edible invasive; steamed like spinach. 1 lb/person." },
  nettle: { lbs_per_person_season: 1, unit_label: "lbs", notes: "[est.] Mineral-rich spring green; soup and tea. 1 lb/person." },
  plantain_herb: { lbs_per_person_season: 0.3, unit_label: "lbs", notes: "[est.] Medicinal leaf; poultices and tea. 0.3 lbs/person." },
  feverfew: { lbs_per_person_season: 0.2, unit_label: "lbs", notes: "[est.] Migraine herb; dried aerial parts. 0.2 lbs/person." },
  st_john_s_wort: { lbs_per_person_season: 0.3, unit_label: "lbs", notes: "[est.] Antidepressant herb; flowers and buds dried. 0.3 lbs/person." },
  rhodiola: { lbs_per_person_season: 0.2, unit_label: "lbs", notes: "[est.] Adaptogen root; very small dried volume. 0.2 lbs/person." },
  // ─── Fruits & Berries ─────────────────────────────────────────────────────
  blackberry: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Primary blackberry crop. 5 lbs/person fresh eating and freezing." },
  blueberry: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Primary blueberry. 5 lbs/person fresh and frozen." },
  gooseberry: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Tart berry; jam and pies. 3 lbs/person from a mature bush." },
  jostaberry: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Blackcurrant \xD7 gooseberry. Same 3 lbs/person target." },
  sea_buckthorn: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Vitamin C berry for juice; tart. 2 lbs/person." },
  currant: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Primary currant; jelly and fresh. 3 lbs/person." },
  fig: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Fresh and dried; 4 lbs/person from mature tree." },
  persimmon: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Autumn fruit; fresh eating. 5 lbs/person from young tree." },
  pawpaw: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Native custard fruit; 4 lbs/person from a small grove." },
  mulberry: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Prolific fruiting tree; fresh, jam. 5 lbs/person." },
  quince: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Cooked fruit; jelly and paste. 4 lbs/person." },
  medlar: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Antique bletted fruit; specialty. 3 lbs/person." },
  hardy_kiwi: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Grape-sized kiwi; 4 lbs/person from a mature vine." },
  honeyberry: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Same as honeyberry_standard. Early berry. 2 lbs/person." },
  lingonberry: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Scandinavian berry; jam and sauce. 2 lbs/person." },
  huckleberry: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Wild-type berry; slow to establish. 2 lbs/person." },
  serviceberry: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Native Amelanchier; early summer. 2 lbs/person." },
  nanking_cherry: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Small tart cherry; jam and fresh. 2 lbs/person." },
  beach_plum: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Coastal shrub plum; jelly. 2 lbs/person." },
  autumn_olive: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Lycopene-rich nitrogen-fixer. 2 lbs/person." },
  juneberry: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Same as serviceberry; Saskatoon. 2 lbs/person." },
  cornelian_cherry: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Sour cherry-like; jam. 2 lbs/person." },
  wolfberry: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Same as goji_berry; native type. 2 lbs/person." },
  // ─── Grains ───────────────────────────────────────────────────────────────
  sorghum: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Grain sorghum; gluten-free flour. 5 lbs/person." },
  milo: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Sorghum variety; grain use. 4 lbs/person." },
  triticale: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Wheat \xD7 rye hybrid; bread grain. 8 lbs/person." },
  winter_rye: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Rye grain for bread; 6 lbs/person." },
  winter_wheat: { lbs_per_person_season: 10, unit_label: "lbs", notes: "[est.] Same as wheat_hard_red; fall-planted. 10 lbs/person." },
  spring_barley: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Same as barley_hulless; malting or food. 5 lbs/person." },
  flax: { lbs_per_person_season: 1, unit_label: "lbs", notes: "[est.] Omega-3 seed; 1 lb/person ground flaxseed." },
  canola: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Oil crop; 2 lbs/person for home pressing." },
  mustard_seed: { lbs_per_person_season: 0.5, unit_label: "lbs", notes: "[est.] Condiment seed; 0.5 lbs/person for home mustard." },
  safflower: { lbs_per_person_season: 1, unit_label: "lbs", notes: "[est.] Oil and dye crop; 1 lb/person." },
  // ─── Legumes ──────────────────────────────────────────────────────────────
  field_peas: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Dry peas for soup; 5 lbs/person." },
  fababean: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Same as fava_beans; 5 lbs/person." },
  soybean: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Dry soy for miso and edamame; 5 lbs/person." },
  lupin: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Lupini beans; need processing. 3 lbs/person dried." },
  // ─── Brassica ─────────────────────────────────────────────────────────────
  ethiopian_kale: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Gomen kale; same as kale_red_russian. 4 lbs/person." },
  siberian_kale: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Cold-hardy kale; same target as kale_red_russian. 4 lbs/person." },
  portuguese_kale: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Couve Galega for caldo verde. 5 lbs/person." },
  red_russian_kale: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Same as kale_red_russian primary entry. 4 lbs/person." },
  lacinato_kale: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Tuscan/dinosaur kale; same target as kale_red_russian. 4 lbs/person." },
  savoy_cabbage: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Crinkled cabbage; soups and rolls. 4 lbs/person." },
  red_cabbage: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Braised, pickled, raw. 4 lbs/person." },
  tyfon: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Turnip-kale cross; salad green. 4 lbs/person." },
  forage_rape: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Young leaves like kale; also forage. 3 lbs/person culinary." },
  // ─── Root ─────────────────────────────────────────────────────────────────
  rutabaga_american_purple_top: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Rutabaga; roasted winter root. 5 lbs/person." },
  maca: { lbs_per_person_season: 1, unit_label: "lbs", notes: "[est.] Andean adaptogen root; dried/powdered. 1 lb fresh = ~quarter lb dried." },
  arracacha: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] South American starchy root; cooked like potato. 4 lbs/person." },
  skirret: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Heritage sweet root; boiled or roasted. 2 lbs/person." },
  // ─── Greens ───────────────────────────────────────────────────────────────
  celtuce: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Stem lettuce; stalks eaten like celery. 3 lbs/person." },
  agretti: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Italian salsola; niche coastal green. 2 lbs/person." },
  samphire: { lbs_per_person_season: 1, unit_label: "lbs", notes: "[est.] Sea samphire; pickle and garnish. 1 lb/person." },
  sea_purslane: { lbs_per_person_season: 1, unit_label: "lbs", notes: "[est.] Coastal edible; salad and garnish. 1 lb/person." },
  glasswort: { lbs_per_person_season: 1, unit_label: "lbs", notes: "[est.] Sea beans; raw or pickled garnish. 1 lb/person." },
  good_king_henry: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Perennial spinach substitute; 2 lbs/person." },
  // ─── Allium ───────────────────────────────────────────────────────────────
  welsh_onion: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Perennial bunching onion; used like scallions. 3 lbs/person." },
  japanese_bunching_onion: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Negi; same as welsh_onion. 3 lbs/person." },
  potato_onion: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Multiplier onion; same as onion_candy. 5 lbs/person." },
  elephant_garlic: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Large mild garlic; roasted like leek. 3 lbs/person." },
  garlic_chives: { lbs_per_person_season: 1, unit_label: "lbs", notes: "[est.] Asian chive; dumplings and stir-fries. 1 lb/person." },
  shallot: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Same as shallots_ambition; primary entry. 4 lbs/person." },
  pickling_onion: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Small bulb onions; pickling batch. 4 lbs/person." },
  // ─── Specialty – aquatic & tropical ──────────────────────────────────────
  lotus_root: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Asian aquatic veg; stir-fried or pickled. 3 lbs/person." },
  water_chestnut: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Aquatic corm; fresh far better than canned. 3 lbs/person." },
  wasabi: { lbs_per_person_season: 0.5, unit_label: "lbs", notes: "[est.] Condiment rhizome; tiny amounts. 0.5 lbs/person." },
  wakame: { lbs_per_person_season: 0.5, unit_label: "lbs", notes: "[est.] Sea vegetable; miso soup. 0.5 lbs fresh per person." },
  // ─── Tuber ────────────────────────────────────────────────────────────────
  tiger_nut: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Small tuber; horchata and snacking. 3 lbs/person dried." },
  // ─── Flower ───────────────────────────────────────────────────────────────
  yarrow: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 6, weeks_season: 10, notes: "[est.] Cut flower and medicinal; 6 stems/week for 10 weeks." },
  // ─── Missing vegetables ───────────────────────────────────────────────────
  pepper_jalape\u00F1o: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Same as pepper_jalape\xF1o; pickling and fresh. 3 lbs/person." },
  artichoke: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Same as artichoke_imperial; 5 lbs/person (~10\u201312 heads)." },
  cardoon: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Artichoke relative; braised stalks. 3 lbs/person." },
  shoots: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Edible shoots (pea, sunflower, etc.); salad garnish. 2 lbs/person." },
  belgian_endive: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Witloof chicory; forced blanched heads. 3 lbs/person." },
  chard: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Primary chard; cut-and-come-again. Same as chard_rainbow at 4 lbs/person." },
  yacon: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Peruvian crispy tuber; eaten raw like apple. 4 lbs/person." },
  mashua: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Andean tuber; roasted or raw. 3 lbs/person specialty use." },
  ulluco: { lbs_per_person_season: 3, unit_label: "lbs", notes: "[est.] Andean tuber; pickled and stir-fried. 3 lbs/person." },
  angelica: { lbs_per_person_season: 0.5, unit_label: "lbs", notes: "[est.] Culinary/medicinal herb; stalks candied and leaves used in tea. 0.5 lbs/person." },
  // ─── Cut flowers (remaining specialty varieties) ───────────────────────────
  agrostemma: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 8, weeks_season: 8, notes: "[est.] Corn cockle; graceful cool-season annual. 8 stems/week." },
  ammobium: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 5, weeks_season: 10, notes: "[est.] Winged everlasting; dried stems. 5 stems/week." },
  ammi: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 8, weeks_season: 10, notes: "[est.] White lace flower; airy filler. 8 stems/week." },
  asclepias: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 5, weeks_season: 10, notes: "[est.] Milkweed; pollinator + cut flower. 5 stems/week." },
  atriplex: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 6, weeks_season: 8, notes: "[est.] Orache/mountain spinach; architectural foliage stems. 6/week." },
  bells_of_ireland: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 5, weeks_season: 8, notes: "[est.] Green statement flower; dried well. 5 stems/week." },
  bupleurum: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 8, weeks_season: 10, notes: "[est.] Yellow-green filler; long-lasting. 8 stems/week." },
  carthamus: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 6, weeks_season: 10, notes: "[est.] Safflower-type cut flower; dried. 6 stems/week." },
  centaurea: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 8, weeks_season: 10, notes: "[est.] Knapweed / cornflower relative. 8 stems/week." },
  cerinthe: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 5, weeks_season: 8, notes: "[est.] Honeywort; blue-purple novelty. 5 stems/week." },
  clarkia: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 8, weeks_season: 8, notes: "[est.] Cool-season cottage flower. 8 stems/week." },
  craspedia: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 5, weeks_season: 10, notes: "[est.] Billy buttons; yellow globe dried flower. 5 stems/week." },
  cynoglossum: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 6, weeks_season: 8, notes: "[est.] Chinese forget-me-not. 6 stems/week." },
  daucus: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 8, weeks_season: 10, notes: "[est.] Wild carrot / Queen Anne's Lace type. 8 stems/week." },
  didiscus: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 6, weeks_season: 8, notes: "[est.] Blue lace flower. 6 stems/week." },
  digitalis: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 4, weeks_season: 6, notes: "[est.] Foxglove spires; biennial. 4 stems/week." },
  dianthus: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 8, weeks_season: 12, notes: "[est.] Carnation/pink; fragrant cut flower. 8 stems/week." },
  eryngium: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 4, weeks_season: 8, notes: "[est.] Sea holly; dramatic blue structural. 4 stems/week." },
  eucalyptus: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 3, weeks_season: 20, notes: "[est.] Foliage filler; long season on perennial shrub. 3 stems/week." },
  gomphrena: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 8, weeks_season: 14, notes: "[est.] Globe amaranth; dried everlasting. 8 stems/week." },
  gypsophila: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 8, weeks_season: 10, notes: "[est.] Baby's breath; classic bouquet filler. 8 stems/week." },
  helipterum: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 6, weeks_season: 10, notes: "[est.] Strawflower relative; everlasting. 6 stems/week." },
  lupine: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 4, weeks_season: 6, notes: "[est.] Lupin flower spires; dramatic cool-season. 4 stems/week." },
  matricaria: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 10, weeks_season: 10, notes: "[est.] Feverfew/chamomile type; prolific daisy. 10 stems/week." },
  monarda: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 6, weeks_season: 8, notes: "[est.] Bee balm flower; also bee_balm proxy. 6 stems/week." },
  nicotiana: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 8, weeks_season: 12, notes: "[est.] Flowering tobacco; fragrant, long-season. 8 stems/week." },
  orlaya: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 6, weeks_season: 10, notes: "[est.] White lace; delicate filler like ammi. 6 stems/week." },
  phacelia: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 8, weeks_season: 8, notes: "[est.] Purple bee flower; cool-season. 8 stems/week." },
  poppy: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 6, weeks_season: 6, notes: "[est.] Papaver; short-season but dramatic. 6 stems/week." },
  portulaca: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 6, weeks_season: 12, notes: "[est.] Moss rose; drought-tolerant summer bloomer. 6 stems/week." },
  saponaria: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 8, weeks_season: 8, notes: "[est.] Soapwort; airy pink filler. 8 stems/week." },
  stock: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 6, weeks_season: 8, notes: "[est.] Fragrant cool-season column flower. 6 stems/week." },
  tithonia: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 6, weeks_season: 10, notes: "[est.] Mexican sunflower; same as mexican_sunflower. 6 stems/week." },
  verbena: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 6, weeks_season: 12, notes: "[est.] Verbena on a stick; long season. 6 stems/week." },
  xeranthemum: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 5, weeks_season: 10, notes: "[est.] Everlasting papery flower; dried. 5 stems/week." },
  cress_ornamental: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 5, weeks_season: 8, notes: "[est.] Ornamental cress; texture filler. 5 stems/week." },
  tulip: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 6, weeks_season: 4, notes: "[est.] Spring bulb; short intense season. 6 stems/week for 4 weeks." },
  crocus: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 4, weeks_season: 3, notes: "[est.] Very early spring bulb; tiny posy stems. 4 stems/week." },
  morning_glory: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 5, weeks_season: 12, notes: "[est.] Climbing annual; fresh daily pick. 5 stems/week." },
  phlox: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 6, weeks_season: 8, notes: "[est.] Fragrant clustered blooms. 6 stems/week." },
  columbine: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 5, weeks_season: 6, notes: "[est.] Aquilegia; delicate spring flower. 5 stems/week." },
  cornflower: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 8, weeks_season: 10, notes: "[est.] Same as bachelor_button. 8 stems/week." },
  bee_balm: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 5, weeks_season: 8, notes: "[est.] Same as monarda. Perennial; 5 stems/week." },
  hollyhock: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 4, weeks_season: 8, notes: "[est.] Tall biennial spire; 4 stems/week." },
  ageratum: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 8, weeks_season: 12, notes: "[est.] Fluffy blue filler; long season. 8 stems/week." },
  alyssum: { lbs_per_person_season: null, unit_label: "bouquets", stems_per_week: 6, weeks_season: 14, notes: "[est.] Fragrant ground-cover; small mixed garnish. 6 stems/week." },
  // --- Auto-injected new crops ---
  beet_cylindra: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Based on beet_chioggia" },
  beet_bulls_blood: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Based on beet_chioggia" },
  beet_early_wonder: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Based on beet_chioggia" },
  beet_red_ace: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Based on beet_chioggia" },
  beet_avalanche: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Based on beet_chioggia" },
  beet_boro: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Based on beet_chioggia" },
  beet_kestrel: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Based on beet_chioggia" },
  beet_merlin: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Based on beet_chioggia" },
  beet_robin: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Based on beet_chioggia" },
  beet_subeto: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Based on beet_chioggia" },
  beet_boldor: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Based on beet_chioggia" },
  beet_crosby_egyptian: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Based on beet_chioggia" },
  lettuce_romaine_parris_island: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Based on lettuce_bibb" },
  lettuce_buttercrunch: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Based on lettuce_bibb" },
  lettuce_black_seeded_simpson: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Based on lettuce_bibb" },
  lettuce_red_sails: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Based on lettuce_bibb" },
  lettuce_nevada: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Based on lettuce_bibb" },
  lettuce_magenta: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Based on lettuce_bibb" },
  lettuce_concept: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Based on lettuce_bibb" },
  lettuce_sierra: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Based on lettuce_bibb" },
  lettuce_slobolt: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Based on lettuce_bibb" },
  lettuce_salad_bowl_green: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Based on lettuce_bibb" },
  lettuce_salad_bowl_red: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Based on lettuce_bibb" },
  lettuce_tom_thumb: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Based on lettuce_bibb" },
  lettuce_winter_density: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Based on lettuce_bibb" },
  bok_choy_joi_choi: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Based on bok_choy" },
  bok_choy_ching_chiang: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Based on bok_choy" },
  bok_choy_win_win_choi: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Based on bok_choy" },
  chinese_cabbage_tokyo_bekana: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Based on chinese_cabbage" },
  komatsuna_vitamin_green: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Based on tatsoi_standard" },
  chrysanthemum_greens_shungiku: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Based on tatsoi_standard" },
  senposai_standard: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Based on tatsoi_standard" },
  hon_tai_sai_standard: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Based on tatsoi_standard" },
  mustard_purple_osaka: { lbs_per_person_season: 1.5, unit_label: "lbs", notes: "[est.] Based on mustard_red_giant" },
  mustard_green_wave: { lbs_per_person_season: 1.5, unit_label: "lbs", notes: "[est.] Based on mustard_red_giant" },
  mizuna_kyoto: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Based on mizuna_standard" },
  mizuna_red_kingdom: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Based on mizuna_standard" },
  komatsuna_carlton: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Based on tatsoi_standard" },
  potato_kennebec: { lbs_per_person_season: 18, unit_label: "lbs", notes: "[est.] Based on potato_russet" },
  potato_katahdin: { lbs_per_person_season: 18, unit_label: "lbs", notes: "[est.] Based on potato_russet" },
  potato_goldrush: { lbs_per_person_season: 18, unit_label: "lbs", notes: "[est.] Based on potato_russet" },
  potato_red_pontiac: { lbs_per_person_season: 18, unit_label: "lbs", notes: "[est.] Based on potato_russet" },
  potato_colorado_rose: { lbs_per_person_season: 18, unit_label: "lbs", notes: "[est.] Based on potato_russet" },
  potato_magic_molly: { lbs_per_person_season: 18, unit_label: "lbs", notes: "[est.] Based on potato_russet" },
  potato_french_fingerling: { lbs_per_person_season: 18, unit_label: "lbs", notes: "[est.] Based on potato_russet" },
  potato_rose_finn_apple: { lbs_per_person_season: 18, unit_label: "lbs", notes: "[est.] Based on potato_russet" },
  potato_adirondack_blue: { lbs_per_person_season: 18, unit_label: "lbs", notes: "[est.] Based on potato_russet" },
  potato_adirondack_red: { lbs_per_person_season: 18, unit_label: "lbs", notes: "[est.] Based on potato_russet" },
  potato_bintje: { lbs_per_person_season: 18, unit_label: "lbs", notes: "[est.] Based on potato_russet" },
  potato_nicola: { lbs_per_person_season: 18, unit_label: "lbs", notes: "[est.] Based on potato_russet" },
  // ─── 104 New Generated Crops ──────────────────────────────────────────
  eggplant_black_beauty: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Eggplant proxy. Same target as ichiban." },
  eggplant_rosa_bianca: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Eggplant proxy. Same target as ichiban." },
  eggplant_ping_tung_long: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Eggplant proxy. Same target as ichiban." },
  eggplant_fairy_tale: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Eggplant proxy. Same target as ichiban." },
  eggplant_little_fingers: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Eggplant proxy. Same target as ichiban." },
  eggplant_listada_de_gandia: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Eggplant proxy. Same target as ichiban." },
  eggplant_prosperosa: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Eggplant proxy. Same target as ichiban." },
  summer_squash_zephyr: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Summer squash proxy. Same as zucchini target." },
  summer_squash_early_prolific_straightneck: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Summer squash proxy. Same as zucchini target." },
  summer_squash_pattypan_sunburst: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Summer squash proxy. Same as zucchini target." },
  summer_squash_pattypan_benning_s_green_tint: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Summer squash proxy. Same as zucchini target." },
  summer_squash_zucchini_gold_rush: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Summer squash proxy. Same as zucchini target." },
  summer_squash_zucchini_cocozelle: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Summer squash proxy. Same as zucchini target." },
  zucchini_raven: { lbs_per_person_season: 6, unit_label: "lbs", notes: "[est.] Summer squash proxy. Same as zucchini target." },
  lebanese_squash_magina: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Generic proxy." },
  hubbard_squash_blue_hubbard: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Generic proxy." },
  turban_squash_turk_s_turban: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Generic proxy." },
  buttercup_squash_burgess: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Generic proxy." },
  red_kuri_squash_hokkaido: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Generic proxy." },
  sweet_dumpling_squash_standard: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Generic proxy." },
  carnival_squash_standard: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Generic proxy." },
  banana_squash_pink_jumbo_banana: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Generic proxy." },
  honeynut_squash_standard: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Generic proxy." },
  acorn_squash_table_king: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Generic proxy." },
  winter_squash_marina_di_chioggia: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Winter squash proxy. Same as butternut." },
  winter_squash_galeux_d_eysines: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Winter squash proxy. Same as butternut." },
  winter_squash_queensland_blue: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Winter squash proxy. Same as butternut." },
  winter_squash_tetsukabuto: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Winter squash proxy. Same as butternut." },
  winter_squash_crown_prince: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Winter squash proxy. Same as butternut." },
  winter_squash_black_futsu: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Winter squash proxy. Same as butternut." },
  pumpkin_howden: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Pumpkin proxy. Same as jack-o-lantern." },
  pumpkin_lumina: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Pumpkin proxy. Same as jack-o-lantern." },
  pumpkin_jarrahdale: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Pumpkin proxy. Same as jack-o-lantern." },
  pumpkin_musquee_de_provence: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Pumpkin proxy. Same as jack-o-lantern." },
  pumpkin_atlantic_giant: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Pumpkin proxy. Same as jack-o-lantern." },
  pumpkin_baby_pam: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Pumpkin proxy. Same as jack-o-lantern." },
  pumpkin_connecticut_field: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Pumpkin proxy. Same as jack-o-lantern." },
  pumpkin_baby_boo: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Pumpkin proxy. Same as jack-o-lantern." },
  watermelon_crimson_sweet: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Watermelon proxy. Same target as sugar baby." },
  watermelon_charleston_gray: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Watermelon proxy. Same target as sugar baby." },
  watermelon_black_diamond: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Watermelon proxy. Same target as sugar baby." },
  watermelon_ali_baba: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Watermelon proxy. Same target as sugar baby." },
  watermelon_jubilee: { lbs_per_person_season: 5, unit_label: "lbs", notes: "[est.] Watermelon proxy. Same target as sugar baby." },
  cantaloupe_athena: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Melon proxy. Same as cantaloupe." },
  cantaloupe_hearts_of_gold: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Melon proxy. Same as cantaloupe." },
  honeydew_green_flesh: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Melon proxy. Same as cantaloupe." },
  casaba_golden_beauty: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Melon proxy. Same as cantaloupe." },
  santa_claus_melon_piel_de_sapo: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Melon proxy. Same as cantaloupe." },
  sprite_melon_standard: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Melon proxy. Same as cantaloupe." },
  kajari_melon_standard: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Melon proxy. Same as cantaloupe." },
  charentais_melon_savor: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Melon proxy. Same as cantaloupe." },
  korean_melon_chamoe: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Melon proxy. Same as cantaloupe." },
  crane_melon_standard: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Melon proxy. Same as cantaloupe." },
  bush_bean_blue_lake_274: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Bush bean proxy. Same as green bush beans." },
  bush_bean_provider: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Bush bean proxy. Same as green bush beans." },
  bush_bean_contender: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Bush bean proxy. Same as green bush beans." },
  bush_bean_jade: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Bush bean proxy. Same as green bush beans." },
  wax_bean_cherokee_wax: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Bush bean proxy. Same as green bush beans." },
  bush_bean_royal_burgundy: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Bush bean proxy. Same as green bush beans." },
  bush_bean_dragon_tongue: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Bush bean proxy. Same as green bush beans." },
  bush_bean_strike: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Bush bean proxy. Same as green bush beans." },
  french_bean_maxibel: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Bush bean proxy. Same as green bush beans." },
  french_bean_rocdor: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Bush bean proxy. Same as green bush beans." },
  pole_bean_blue_lake_pole: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Pole bean proxy. Same target as pole beans." },
  pole_bean_kentucky_blue: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Pole bean proxy. Same target as pole beans." },
  pole_bean_romano: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Pole bean proxy. Same target as pole beans." },
  pole_bean_fortex: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Pole bean proxy. Same target as pole beans." },
  pole_bean_trionfo_violetto: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Pole bean proxy. Same target as pole beans." },
  pole_bean_seychelles: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Pole bean proxy. Same target as pole beans." },
  yardlong_bean_red_noodle: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Pole bean proxy. Same target as pole beans." },
  lima_bean_king_of_the_garden: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Pole bean proxy. Same target as pole beans." },
  pole_bean_lazy_housewife: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Pole bean proxy. Same target as pole beans." },
  pole_bean_cherokee_trail_of_tears: { lbs_per_person_season: 8, unit_label: "lbs", notes: "[est.] Pole bean proxy. Same target as pole beans." },
  snow_pea_oregon_sugar_pod_ii: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Pea proxy. Same target as sugar snap." },
  snap_pea_sugar_snap: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Pea proxy. Same target as sugar snap." },
  snap_pea_super_sugar_snap: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Pea proxy. Same target as sugar snap." },
  snap_pea_cascadia: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Pea proxy. Same target as sugar snap." },
  shelling_pea_lincoln: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Pea proxy. Same target as sugar snap." },
  shelling_pea_thomas_laxton: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Pea proxy. Same target as sugar snap." },
  parsley_moss_curled: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Parsley proxy. Same target as flat leaf." },
  parsley_gigante_d_italia: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Parsley proxy. Same target as flat leaf." },
  parsley_krausa: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Parsley proxy. Same target as flat leaf." },
  root_parsley_hamburg: { lbs_per_person_season: 2, unit_label: "lbs", notes: "[est.] Parsley proxy. Same target as flat leaf." },
  kale_lacinato: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Kale proxy. Same target as red russian." },
  kale_red_russian: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Kale proxy. Same target as red russian." },
  kale_winterbor: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Kale proxy. Same target as red russian." },
  kale_redbor: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Kale proxy. Same target as red russian." },
  kale_scarlet: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Kale proxy. Same target as red russian." },
  kale_white_russian: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Kale proxy. Same target as red russian." },
  kale_dazzling_blue: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Kale proxy. Same target as red russian." },
  kale_premier: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Kale proxy. Same target as red russian." },
  cabbage_golden_acre: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Cabbage proxy. Same target as storage cabbage." },
  cabbage_copenhagen_market: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Cabbage proxy. Same target as storage cabbage." },
  cabbage_red_express: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Cabbage proxy. Same target as storage cabbage." },
  savoy_cabbage_perfection: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Cabbage proxy. Same target as storage cabbage." },
  cabbage_late_flat_dutch: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Cabbage proxy. Same target as storage cabbage." },
  cabbage_brunswick: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Cabbage proxy. Same target as storage cabbage." },
  dill_mammoth_long_island: { lbs_per_person_season: 1, unit_label: "lbs", notes: "[est.] Dill proxy. Same target as fernleaf." },
  dill_dukat: { lbs_per_person_season: 1, unit_label: "lbs", notes: "[est.] Dill proxy. Same target as fernleaf." },
  dill_hercules: { lbs_per_person_season: 1, unit_label: "lbs", notes: "[est.] Dill proxy. Same target as fernleaf." },
  florence_fennel_orion: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Fennel proxy. Same target as bronze." },
  florence_fennel_zefa_fino: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Fennel proxy. Same target as bronze." },
  florence_fennel_perfection: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Fennel proxy. Same target as bronze." },
  sweet_fennel_standard: { lbs_per_person_season: 4, unit_label: "lbs", notes: "[est.] Fennel proxy. Same target as bronze." }
};
var homeConsumption_default = HOME_CONSUMPTION;

// src/services/climateService.js
var import_async_storage = __toESM(require_commonjs());
var Y = (/* @__PURE__ */ new Date()).getFullYear();
var USDA_ZONE_FROST_MAP = {
  "3a": { last_frost: `${Y}-06-01`, first_frost: `${Y}-09-10`, frost_free: 101 },
  "3b": { last_frost: `${Y}-05-20`, first_frost: `${Y}-09-20`, frost_free: 122 },
  "4a": { last_frost: `${Y}-05-10`, first_frost: `${Y}-10-01`, frost_free: 143 },
  "4b": { last_frost: `${Y}-05-01`, first_frost: `${Y}-10-08`, frost_free: 159 },
  "5a": { last_frost: `${Y}-04-20`, first_frost: `${Y}-10-15`, frost_free: 177 },
  "5b": { last_frost: `${Y}-04-10`, first_frost: `${Y}-10-20`, frost_free: 192 },
  "6a": { last_frost: `${Y}-04-01`, first_frost: `${Y}-10-28`, frost_free: 209 },
  "6b": { last_frost: `${Y}-03-22`, first_frost: `${Y}-11-05`, frost_free: 227 },
  "7a": { last_frost: `${Y}-03-15`, first_frost: `${Y}-11-15`, frost_free: 244 },
  "7b": { last_frost: `${Y}-03-05`, first_frost: `${Y}-11-25`, frost_free: 264 },
  "8a": { last_frost: `${Y}-03-01`, first_frost: `${Y}-12-01`, frost_free: 274 },
  "8b": { last_frost: `${Y}-03-15`, first_frost: `${Y}-12-10`, frost_free: 269 },
  "9a": { last_frost: `${Y}-02-15`, first_frost: `${Y}-12-15`, frost_free: 302 },
  "9b": { last_frost: `${Y}-01-25`, first_frost: `${Y}-12-25`, frost_free: 333 },
  "10a": { last_frost: null, first_frost: null, frost_free: 365 },
  "10b": { last_frost: null, first_frost: null, frost_free: 365 },
  "11a": { last_frost: null, first_frost: null, frost_free: 365 },
  "11b": { last_frost: null, first_frost: null, frost_free: 365 }
};
var USDA_ZONES = Object.keys(USDA_ZONE_FROST_MAP);
var PORTLAND_OR_FALLBACK = {
  lat: 45.5231,
  lon: -122.6765,
  frost_free_days: 210,
  // Willamette Valley average (zone 8b) — ~Apr 2 to Oct 30
  last_frost_date: `${(/* @__PURE__ */ new Date()).getFullYear()}-04-02`,
  first_frost_date: `${(/* @__PURE__ */ new Date()).getFullYear()}-10-30`,
  usda_zone: "8b",
  soil_type: "Silty Loam",
  elevation_ft: 50,
  sun_exposure: "High (South-Facing)",
  fetched_at: (/* @__PURE__ */ new Date()).toISOString(),
  _is_fallback: true
};
function getSeedStartDate(lastFrostDateStr, weeksBeforeLastFrost) {
  const lastFrost = /* @__PURE__ */ new Date(`${lastFrostDateStr}T00:00:00`);
  const seedStart = new Date(lastFrost);
  seedStart.setDate(seedStart.getDate() - weeksBeforeLastFrost * 7);
  return seedStart.toISOString().split("T")[0];
}
var SOIL_TEMP_OFFSET_DAYS = {
  "Nightshade": 35,
  // tomato, pepper, eggplant — soil 60 °F+
  "Cucurbit": 21,
  // squash, cucumber, melon — soil 55 °F+
  "Legume": 14,
  // beans, warm-season legumes — soil 50 °F+
  "Grain": 14,
  // corn — soil 50 °F+
  "Herb": 35,
  // basil, lemon verbena etc. — HIGH cold sensitivity
  "Flower": 21,
  // annual warm flowers (zinnia, marigold)
  "Tuber": 28,
  // sweet potato slips — warm soil critical
  "Fruit": 21,
  // strawberry runners etc.
  "Specialty": 21,
  // okra, celery etc.
  "_default": 21
  // safe fallback for any other warm category
};
function getIdealOffsetDays(crop) {
  const isWarm = crop.season === "warm";
  if (isWarm) {
    const nameFilter = (crop.name || "").toLowerCase();
    const noteFilter = ((crop.notes || "") + " " + (crop.description || "")).toLowerCase();
    const isDiva = crop.category === "Herb" || // Basil, Lemon Verbena, Stevia
    nameFilter.includes("eggplant");
    if (isDiva) {
      return 60;
    }
    const isHeatSeeker = nameFilter.includes("pepper") || // Hot & Sweet Peppers
    nameFilter.includes("sweet potato") || // Sweet Potatoes
    nameFilter.includes("okra") || // Okra
    nameFilter.includes("melon") || // Watermelons/Cantaloupe
    nameFilter.includes("tomatillo") || // Tomatillos
    nameFilter.includes("winter squash") || // Winter Squash explicit name
    noteFilter.includes("winter squash");
    if (isHeatSeeker) {
      return 50;
    }
    const isStandardWarm = crop.category === "Nightshade" || // Tomatoes
    crop.category === "Cucurbit";
    if (isStandardWarm) {
      return 35;
    }
    return SOIL_TEMP_OFFSET_DAYS[crop.category] ?? SOIL_TEMP_OFFSET_DAYS._default;
  } else {
    if (crop.seed_type !== "TP")
      return -28;
    return crop.hard_frost ? -14 : 0;
  }
}
function addDays(dateStr, days) {
  const d = /* @__PURE__ */ new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() + days);
  return d.toISOString().split("T")[0];
}
function formatDateDisplay(dateStr) {
  const date = /* @__PURE__ */ new Date(`${dateStr}T00:00:00`);
  return date.toLocaleDateString("en-US", { month: "long", day: "numeric" });
}

// src/services/homeGardenCalculator.js
var DEFAULTS = {
  BED_WIDTH_FT: 4,
  BED_LENGTH_FT: 8,
  PATHWAY_WIDTH_FT: 2,
  WHEELBARROW_PATH_FT: 4,
  LOSS_BUFFER: 0.8
  // legacy fallback, see GERMINATION_RATES below
};
var GERMINATION_RATES = {
  //  Category          Rate   Notes (USDA/Cornell sources)
  "Greens": 0.8,
  // lettuce/spinach/arugula: 75–85%
  "Brassica": 0.8,
  // cabbage/broccoli/kale: 75–85%
  "Root": 0.68,
  // carrot 55–75%, beet 75–80%, parsnip 60–70% → weighted avg
  "Tuber": 0.9,
  // slips/sets, not true seed; loss is rare
  "Allium": 0.72,
  // onion 65–80%, leek 65–80%
  "Legume": 0.88,
  // beans/peas: 80–95% — very reliable germinators
  "Herb": 0.65,
  // notoriously variable: basil 80%, thyme 55%, parsley 60%
  "Nightshade": 0.75,
  // tomato 80–90%, pepper 60–80%, eggplant 65–75%
  "Cucurbit": 0.88,
  // cucumber/squash/melon: 80–95%
  "Flower": 0.7,
  // broad range across species
  "Specialty": 0.75,
  // asparagus 65–80%, celery 55–70%, okra 75–85%
  "Grain": 0.82,
  // wheat/oats/corn: 75–90%
  "Fruit": 0.85,
  // berry/perennial starts; losses mostly planting shock
  "Cover Crop": 0.8
  // clover/rye/vetch: 75–85%
};
var GERMINATION_RATE_OVERRIDES = {
  // Notoriously slow/unreliable germinators
  parsley_flat_leaf: 0.55,
  // Cornell: parsley 50–60% even in ideal conditions
  parsley_root: 0.55,
  parsley_moss_curled: 0.55,
  celery_utah: 0.55,
  // celery needs light + precise temp; 50–60%
  celery_par_cel: 0.55,
  leek_giant_musselburgh: 0.6,
  // leeks slightly worse than onions: 55–65%
  carrot_nantes: 0.6,
  // carrots dry out easily: 55–70%
  carrot_chantenay: 0.6,
  carrot_cosmic_purple: 0.6,
  carrot_white: 0.6,
  pepper_ghost: 0.55,
  // superhot peppers: very slow, unreliable germ.
  pepper_aji_amarillo: 0.6,
  salsify_mammoth: 0.6,
  // salsify: 55–65%
  scorzonera_standard: 0.6,
  // High-reliability germinators (override Herb category’s 0.65)
  basil_genovese: 0.82,
  basil_thai: 0.82,
  basil_purple: 0.8,
  basil_lemon: 0.8,
  cilantro_santo: 0.78,
  cilantro_slow_bolt: 0.78,
  dill_fernleaf: 0.8,
  // Reliable cucurbit
  cucumber_marketmore: 0.9,
  zucchini_black_beauty: 0.92,
  watermelon_sugar_baby: 0.85,
  // Reliable nightshade (tomato)
  tomato_heirloom_beefsteak: 0.85,
  tomato_roma: 0.85,
  tomato_celebrity: 0.88,
  cherry_tomato_sungold: 0.85,
  // Legumes: peas slightly lower than beans in cold soils
  peas_sugar_snap: 0.82,
  snap_peas_cascadia: 0.82
};
function germinationRate(crop) {
  return crop.germination_rate_pct ?? GERMINATION_RATE_OVERRIDES[crop.id] ?? GERMINATION_RATES[crop.category] ?? DEFAULTS.LOSS_BUFFER;
}
var INDOOR_RECOMMENDED_HERB_IDS = /* @__PURE__ */ new Set([
  "parsley_curled",
  "parsley_flat_leaf",
  "parsley_italian",
  "celery_utah",
  "celeriac_giant_prague",
  "lemon_verbena",
  "stevia_standard",
  "marjoram_standard",
  "ashwagandha_standard"
]);
function startMethod(crop) {
  const cat = crop.category ?? "";
  const dtm = crop.dtm ?? 0;
  const minFFD = crop.min_frost_free_days ?? 0;
  if (cat === "Nightshade")
    return "indoor_essential";
  if (cat === "Cucurbit")
    return "indoor_recommended";
  if (INDOOR_RECOMMENDED_HERB_IDS.has(crop.id))
    return "indoor_recommended";
  if (crop.season === "warm" && (dtm >= 70 || minFFD >= 90))
    return "indoor_recommended";
  return "direct_sow";
}
function calculatePlantsNeeded(crop, familySize, gardenProfile = null, overrideTargetLbs = null) {
  const consumption = homeConsumption_default[crop.id];
  if (!consumption || consumption.lbs_per_person_season === null) {
    if (consumption?.stems_per_week != null) {
      return calculateFlowerNeed(crop, familySize, consumption, gardenProfile);
    }
    return {
      cropId: crop.id,
      cropName: crop.name,
      isSupported: false,
      reason: "No household consumption target for this crop type."
    };
  }
  const targetLbs = overrideTargetLbs !== null ? overrideTargetLbs : consumption.lbs_per_person_season * familySize;
  const yieldPer100ft = crop.yield_lbs_per_100ft ?? 0;
  if (yieldPer100ft === 0) {
    return {
      cropId: crop.id,
      cropName: crop.name,
      isSupported: false,
      reason: "Yield data not available for this crop."
    };
  }
  const linearFeetNeeded = Math.ceil(targetLbs / yieldPer100ft * 100);
  const inRowSpacingIn = crop.in_row_spacing_in ?? 6;
  const plantsPerFoot = 12 / inRowSpacingIn;
  const plantsNeeded = Math.ceil(linearFeetNeeded * plantsPerFoot);
  const germRate = germinationRate(crop);
  const seedsToStart = Math.ceil(plantsNeeded / germRate);
  const rowsPerBed = crop.rows_per_30in_bed ? Math.round(crop.rows_per_30in_bed * (DEFAULTS.BED_WIDTH_FT / 2.5)) : Math.floor(DEFAULTS.BED_WIDTH_FT * 12 / (crop.row_spacing_in ?? 12));
  const bedFeetPerRow = DEFAULTS.BED_LENGTH_FT;
  const totalBedRowFt = rowsPerBed * bedFeetPerRow;
  const bedsNeeded = totalBedRowFt > 0 ? Math.ceil(linearFeetNeeded / totalBedRowFt) : Math.ceil(linearFeetNeeded / DEFAULTS.BED_LENGTH_FT);
  const yieldLow = Math.round(targetLbs * 0.8);
  const yieldHigh = Math.round(targetLbs * 1.2);
  const CUT_AND_COME_AGAIN_CATEGORIES = /* @__PURE__ */ new Set(["Greens", "Herb"]);
  const HEAD_WEIGHTS = {
    // Brassicas
    "broccoli_belstar": 2.5,
    "cauliflower_snowball": 2,
    "cabbage_storage": 3.5,
    "napa_cabbage": 3,
    "romanesco": 2.5,
    "brussels_sprouts": 0.05,
    // per sprout (~50 sprouts per lb)
    "kohlrabi_kolibri": 0.5,
    "cabbage_red": 3,
    "cabbage_savoy": 3,
    "cabbage_early_jersey": 2.5,
    // Others
    "fennel_bronze": 0.5,
    "celery_utah": 1.5,
    "celeriac_monarch": 1,
    "endive_escarole": 0.75,
    "radicchio": 0.5,
    "artichoke_primary": 0.5,
    // per globe
    "globe_artichoke_imperial": 0.5,
    "globe_artichoke_violetto": 0.4
  };
  const HEADING_CROPS = new Set(Object.keys(HEAD_WEIGHTS));
  const headWeightLb = HEAD_WEIGHTS[crop.id] ?? null;
  const headCountLow = headWeightLb != null ? Math.round(yieldLow / headWeightLb) : null;
  const headCountHigh = headWeightLb != null ? Math.round(yieldHigh / headWeightLb) : null;
  const INDETERMINATE_CROPS = /* @__PURE__ */ new Set([
    "tomato_heirloom_beefsteak",
    "cherry_tomato_sungold",
    "pepper_sweet",
    "pepper_jalape\xF1o",
    "hot_pepper_habanero",
    "eggplant_ichiban",
    "cucumber_marketmore",
    "zucchini_black_beauty",
    "summer_squash_pattypan",
    "tomatillo_grande",
    "ground_cherry_cossack",
    "beans_green_bush",
    "runner_beans",
    "peas_sugar_snap",
    "snap_peas_cascadia",
    "okra_clemson"
  ]);
  let harvestStyle;
  if (CUT_AND_COME_AGAIN_CATEGORIES.has(crop.category)) {
    harvestStyle = "Cut-and-come-again \u2014 harvest outer leaves weekly, plant keeps producing";
  } else if (HEADING_CROPS.has(crop.id)) {
    harvestStyle = "Harvest main head when ready, then pick side shoots over several weeks";
  } else if (INDETERMINATE_CROPS.has(crop.id)) {
    harvestStyle = "Pick fruit repeatedly as it ripens \u2014 plant produces all season";
  } else if (crop.harvest_count && crop.harvest_count <= 1) {
    harvestStyle = "Harvest once when ready, then pull plant";
  } else {
    harvestStyle = crop.harvest_frequency ?? null;
  }
  const inGroundDays = (crop.dtm ?? 0) + (crop.harvest_window_days ?? 0);
  const needsSuccession = (crop.harvest_window_days ?? 60) < 35 && CUT_AND_COME_AGAIN_CATEGORIES.has(crop.category);
  const successionNote = needsSuccession ? `Sow every 2\u20133 weeks for a continuous supply \u2014 each sowing lasts ~${crop.harvest_window_days ?? 21} days before bolting` : null;
  let indoorSeedDate = null;
  let directSowDate = null;
  let transplantDate = null;
  let todayIndoorDate = null;
  let todayTransplantDate = null;
  let todayDirectSowDate = null;
  let isLateStart = false;
  let lateStartCaveat = null;
  let indoorSeedDateRaw = null;
  let directSowDateRaw = null;
  let transplantDateRaw = null;
  let harvestStartDateRaw = null;
  let harvestEndDateRaw = null;
  let harvestWindowDisplay = null;
  let todayHarvestWindowDisplay = null;
  const lastFrost = gardenProfile?.last_frost_date ?? null;
  const frostFreeDays = gardenProfile?.frost_free_days ?? null;
  const todayStr = (/* @__PURE__ */ new Date()).toISOString().split("T")[0];
  if (lastFrost) {
    if (crop.seed_type === "TP") {
      const tpOffset = getIdealOffsetDays(crop);
      const weeksBeforeTP = crop.seed_start_weeks_before_transplant;
      let recommendBuyStarts2 = false;
      if (weeksBeforeTP) {
        const rawIndoor = getSeedStartDate(lastFrost, weeksBeforeTP);
        indoorSeedDate = formatDateDisplay(rawIndoor);
        indoorSeedDateRaw = typeof rawIndoor === "string" ? rawIndoor : rawIndoor.toISOString().split("T")[0];
        todayIndoorDate = formatDateDisplay(addDays(todayStr, 0));
        const todayTPDate = addDays(todayStr, weeksBeforeTP * 7);
        todayTransplantDate = formatDateDisplay(todayTPDate);
        const idealTPDate = addDays(lastFrost, tpOffset);
        isLateStart = new Date(todayTPDate) > new Date(idealTPDate);
        const daysUntilIdealTP = Math.round((new Date(idealTPDate) - new Date(todayStr)) / (1e3 * 60 * 60 * 24));
        if (daysUntilIdealTP <= 21) {
          recommendBuyStarts2 = true;
        }
      }
      const rawTP = addDays(lastFrost, tpOffset);
      transplantDate = formatDateDisplay(rawTP);
      transplantDateRaw = typeof rawTP === "string" ? rawTP : rawTP;
      if (crop.dtm) {
        harvestStartDateRaw = addDays(transplantDateRaw, crop.dtm);
        let hsDisplay = formatDateDisplay(harvestStartDateRaw);
        let heDisplay = "";
        let tpDayForToday = addDays(todayStr, weeksBeforeTP ? weeksBeforeTP * 7 : 0);
        let todayHSRaw = addDays(tpDayForToday, crop.dtm);
        let todayHsDisplay = formatDateDisplay(todayHSRaw);
        let todayHeDisplay = "";
        if (crop.harvest_window_days) {
          harvestEndDateRaw = addDays(harvestStartDateRaw, crop.harvest_window_days);
          heDisplay = `\u2013${formatDateDisplay(harvestEndDateRaw)}`;
          let todayHERaw = addDays(todayHSRaw, crop.harvest_window_days);
          todayHeDisplay = `\u2013${formatDateDisplay(todayHERaw)}`;
        }
        harvestWindowDisplay = `${hsDisplay}${heDisplay}`;
        todayHarvestWindowDisplay = `${todayHsDisplay}${todayHeDisplay}`;
      }
    } else {
      const dsOffset = getIdealOffsetDays(crop);
      const rawDS = addDays(lastFrost, dsOffset);
      directSowDate = formatDateDisplay(rawDS);
      directSowDateRaw = typeof rawDS === "string" ? rawDS : rawDS;
      todayDirectSowDate = formatDateDisplay(addDays(todayStr, 0));
      const idealDS = addDays(lastFrost, dsOffset);
      isLateStart = new Date(todayStr) > new Date(idealDS);
      if (crop.dtm) {
        harvestStartDateRaw = addDays(directSowDateRaw, crop.dtm);
        let hsDisplay = formatDateDisplay(harvestStartDateRaw);
        let heDisplay = "";
        let todayHSRaw = addDays(todayStr, crop.dtm);
        let todayHsDisplay = formatDateDisplay(todayHSRaw);
        let todayHeDisplay = "";
        if (crop.harvest_window_days) {
          harvestEndDateRaw = addDays(harvestStartDateRaw, crop.harvest_window_days);
          heDisplay = `\u2013${formatDateDisplay(harvestEndDateRaw)}`;
          let todayHERaw = addDays(todayHSRaw, crop.harvest_window_days);
          todayHeDisplay = `\u2013${formatDateDisplay(todayHERaw)}`;
        }
        harvestWindowDisplay = `${hsDisplay}${heDisplay}`;
        todayHarvestWindowDisplay = `${todayHsDisplay}${todayHeDisplay}`;
      }
    }
  }
  let successionDates = [];
  let todaySuccessionDates = [];
  const anchorSowRaw = crop.seed_type === "TP" ? indoorSeedDateRaw : directSowDateRaw;
  if (needsSuccession && anchorSowRaw && gardenProfile?.first_frost_date) {
    const interval = crop.harvest_window_days ?? 14;
    const dtm = crop.dtm ?? 30;
    const tpWeeks = crop.seed_start_weeks_before_transplant ?? 0;
    const firstFrost = gardenProfile.first_frost_date;
    for (let round = 2; round <= 8; round++) {
      const sowRaw = addDays(anchorSowRaw, (round - 1) * interval);
      const maturityRaw = crop.seed_type === "TP" ? addDays(sowRaw, tpWeeks * 7 + dtm) : addDays(sowRaw, dtm);
      const sow10 = typeof sowRaw === "string" ? sowRaw.substring(0, 10) : sowRaw;
      const mat10 = typeof maturityRaw === "string" ? maturityRaw.substring(0, 10) : maturityRaw;
      if (mat10 > firstFrost)
        break;
      successionDates.push({
        round,
        dateRaw: sow10,
        dateDisplay: formatDateDisplay(sow10)
      });
    }
    if (isLateStart) {
      for (let round = 2; round <= 8; round++) {
        const sowRaw = addDays(todayStr, (round - 1) * interval);
        const maturityRaw = crop.seed_type === "TP" ? addDays(sowRaw, tpWeeks * 7 + dtm) : addDays(sowRaw, dtm);
        const sow10 = typeof sowRaw === "string" ? sowRaw.substring(0, 10) : sowRaw;
        const mat10 = typeof maturityRaw === "string" ? maturityRaw.substring(0, 10) : maturityRaw;
        if (mat10 > firstFrost)
          break;
        todaySuccessionDates.push({
          round,
          dateRaw: sow10,
          dateDisplay: formatDateDisplay(sow10)
        });
      }
    }
  }
  const recommendBuyStartsVal = typeof recommendBuyStarts !== "undefined" ? recommendBuyStarts : false;
  if (isLateStart) {
    if (recommendBuyStartsVal) {
      if (!crop.late_transplant_tolerant) {
        lateStartCaveat = "Strongly suggest purchasing starts. Starting from seed now will likely fail to produce a harvest.";
      } else {
        lateStartCaveat = "Starting seeds late may reduce yield or cause delays. Purchasing starts is recommended to stay on schedule.";
      }
    } else {
      const isTimePressed = crop.min_frost_free_days >= 90 || crop.season === "warm" || crop.dtm >= 80;
      if (isTimePressed) {
        lateStartCaveat = "Starting later may reduce yield or prevent full ripening \u2014 still worth trying.";
      } else {
        lateStartCaveat = "Starting later than ideal is fine for this crop \u2014 expect a shifted harvest.";
      }
    }
  }
  return {
    cropId: crop.id,
    cropName: crop.name,
    variety: crop.variety,
    emoji: crop.emoji,
    isSupported: true,
    isFlower: false,
    category: crop.category,
    // needed by SeedShoppingList + ActionCalendar
    germRate,
    // germination rate (0–1) — used by ActionCalendar for seeds/cell
    startMethod: startMethod(crop),
    // 'direct_sow' | 'indoor_recommended' | 'indoor_essential'
    // Core numbers
    familySize,
    targetLbs: Math.round(targetLbs),
    linearFeetNeeded,
    plantsNeeded,
    seedsToStart,
    bedsNeeded,
    inRowSpacingIn,
    rowsPerBed,
    // Rich metadata from the crop record
    dtm: crop.dtm,
    harvestWindowDays: crop.harvest_window_days,
    inGroundDays: inGroundDays > 0 ? inGroundDays : null,
    seedType: crop.seed_type,
    // 'DS' or 'TP'
    seedStartWeeks: crop.seed_start_weeks_before_transplant,
    harvestStyle,
    // plain-English harvest cadence
    harvestCount: crop.harvest_count,
    rowSpacingIn: crop.row_spacing_in,
    // row spacing (30"-bed basis)
    rowsPer30inBed: crop.rows_per_30in_bed,
    // rows per 30" bed
    season: crop.season,
    minFrostFreeDays: crop.min_frost_free_days,
    frostFreeDays,
    // from gardenProfile
    notes: crop.notes,
    needsSuccession,
    // true = bolt-prone, succession-plant
    successionDates,
    // [{round, dateRaw, dateDisplay}] — exact sow dates
    todaySuccessionDates,
    // shifted dates starting from today
    successionNote,
    // human-readable succession callout
    // Computed calendar dates (null if no gardenProfile)
    indoorSeedDate,
    directSowDate,
    transplantDate,
    // "If you started today" scenario dates
    todayIndoorDate,
    todayTransplantDate,
    todayDirectSowDate,
    isLateStart,
    recommendBuyStarts: typeof recommendBuyStarts !== "undefined" ? recommendBuyStarts : false,
    lateStartCaveat,
    // Raw ISO date strings for ActionCalendar sorting/grouping
    indoorSeedDateRaw,
    directSowDateRaw,
    transplantDateRaw,
    harvestStartDateRaw,
    harvestEndDateRaw,
    harvestWindowDisplay,
    todayHarvestWindowDisplay,
    // Yield expectation range
    yieldLow,
    yieldHigh,
    yieldUnit: consumption.unit_label,
    // Head count (non-null for heading crops like broccoli, cabbage, cauliflower)
    headCountLow,
    headCountHigh,
    headWeightLb,
    consumptionNotes: consumption.notes,
    // Report string
    report: buildPlantReport({
      crop,
      familySize,
      targetLbs,
      linearFeetNeeded,
      plantsNeeded,
      seedsToStart,
      seedType: crop.seed_type
    })
  };
}
function calculateFlowerNeed(crop, familySize, consumption, gardenProfile = null) {
  const stemsPerWeek = consumption.stems_per_week ?? 5;
  const weeksSeason = consumption.weeks_season ?? 10;
  const totalStemsNeeded = stemsPerWeek * weeksSeason * familySize;
  const stemsPerPlantPerWeek = 2.5;
  const plantsNeeded = Math.ceil(totalStemsNeeded / (stemsPerPlantPerWeek * weeksSeason));
  const seedsToStart = Math.ceil(plantsNeeded / DEFAULTS.LOSS_BUFFER);
  const inRowSpacingIn = crop.in_row_spacing_in ?? 6;
  const linearFeetNeeded = Math.ceil(plantsNeeded / (12 / inRowSpacingIn));
  let indoorSeedDate = null;
  let transplantDate = null;
  const lastFrost = gardenProfile?.last_frost_date ?? null;
  if (lastFrost && crop.seed_type === "TP" && crop.seed_start_weeks_before_transplant) {
    indoorSeedDate = formatDateDisplay(getSeedStartDate(lastFrost, crop.seed_start_weeks_before_transplant));
    transplantDate = formatDateDisplay(lastFrost);
  }
  return {
    cropId: crop.id,
    cropName: crop.name,
    variety: crop.variety,
    emoji: crop.emoji,
    isSupported: true,
    isFlower: true,
    familySize,
    targetLbs: null,
    stemsPerWeek,
    weeksSeason,
    totalStemsNeeded,
    plantsNeeded,
    seedsToStart,
    linearFeetNeeded,
    bedsNeeded: Math.ceil(linearFeetNeeded / (DEFAULTS.BED_LENGTH_FT * 2)),
    dtm: crop.dtm,
    seedType: crop.seed_type,
    harvestMethod: crop.harvest_method,
    harvestStyle: "Weekly harvest (cut stems at bud stage to encourage more blooms)",
    season: crop.season,
    notes: crop.notes,
    indoorSeedDate,
    transplantDate,
    yieldUnit: "bouquets",
    consumptionNotes: consumption.notes,
    report: `Plant ${plantsNeeded} ${crop.name} plants (${linearFeetNeeded} row-ft) to harvest ~${stemsPerWeek} stems/week for ${weeksSeason} weeks.`
  };
}
function buildPlantReport({ crop, familySize, targetLbs, linearFeetNeeded, plantsNeeded, seedsToStart, seedType }) {
  const qty = seedType === "TP" ? `${seedsToStart} transplants` : `seed for ${linearFeetNeeded} row-ft`;
  return `To harvest ~${Math.round(targetLbs)} lbs of ${crop.name} for ${familySize} person${familySize !== 1 ? "s" : ""}: plant ${qty} (${linearFeetNeeded} row-ft).`;
}
function getCropEarliestActionOffset(crop) {
  if (crop.seed_type === "TP") {
    const tpOffset = getIdealOffsetDays(crop);
    const weeksBefore = crop.seed_start_weeks_before_transplant || 4;
    return tpOffset - weeksBefore * 7;
  } else {
    return getIdealOffsetDays(crop);
  }
}
function getClusterKey(crop) {
  if (crop.isFlower)
    return crop.id;
  const name = (crop.name || "").toLowerCase();
  if (name.includes("tomato"))
    return "tomato";
  if (name.includes("pepper"))
    return "pepper";
  if (name.includes("squash") || name.includes("pumpkin"))
    return "squash";
  if (name.includes("bean") && !name.includes("soybean"))
    return "bean";
  if (name.includes("pea") && !name.includes("cowpea") && !name.includes("pigeon"))
    return "pea";
  if (name.includes("potato") && !name.includes("sweet"))
    return "potato";
  if (name.includes("cabbage"))
    return "cabbage";
  if (name.includes("lettuce"))
    return "lettuce";
  if (name.includes("onion") || name.includes("shallot"))
    return "onion";
  if (name.includes("melon") || name.includes("cantaloupe"))
    return "melon";
  if (name.includes("cucumber"))
    return "cucumber";
  if (name.includes("carrot"))
    return "carrot";
  if (name.includes("radish"))
    return "radish";
  if (name.includes("spinach"))
    return "spinach";
  if (name.includes("beet"))
    return "beet";
  if (name.includes("turnip"))
    return "turnip";
  if (name.includes("leek"))
    return "leek";
  if (name.includes("scallion"))
    return "scallion";
  if (name.includes("chive"))
    return "chive";
  if (name.includes("garlic"))
    return "garlic";
  if (name.includes("strawberry"))
    return "strawberry";
  if (name.includes("raspberry"))
    return "raspberry";
  if (name.includes("blackberry"))
    return "blackberry";
  if (name.includes("mustard"))
    return "mustard";
  return name;
}
function calculateClusterTargets(selectedCrops, familySize) {
  const clusters = {};
  for (const crop of selectedCrops) {
    const key = getClusterKey(crop);
    if (!clusters[key])
      clusters[key] = [];
    clusters[key].push(crop);
  }
  const overrideTargets = {};
  for (const cropGroup of Object.values(clusters)) {
    if (cropGroup.length === 1)
      continue;
    const activeCrops = cropGroup.filter((c) => {
      const consumption = homeConsumption_default[c.id];
      return consumption && consumption.lbs_per_person_season != null;
    });
    if (activeCrops.length <= 1)
      continue;
    let maxBaseLbs = 0;
    let totalBaseSum = 0;
    for (const crop of activeCrops) {
      const baseLbs = homeConsumption_default[crop.id].lbs_per_person_season;
      if (baseLbs > maxBaseLbs)
        maxBaseLbs = baseLbs;
      totalBaseSum += baseLbs;
    }
    const familyClusterLimit = maxBaseLbs * familySize;
    if (totalBaseSum > 0) {
      for (const crop of activeCrops) {
        const baseLbs = homeConsumption_default[crop.id].lbs_per_person_season;
        const proportion = baseLbs / totalBaseSum;
        const apportionedTarget = Math.round(familyClusterLimit * proportion);
        overrideTargets[crop.id] = apportionedTarget;
      }
    }
  }
  return overrideTargets;
}
function calculateGardenPlan(selectedCrops, familySize, gardenProfile = null) {
  const overrideTargets = calculateClusterTargets(selectedCrops, familySize);
  const sortedCrops = [...selectedCrops].sort((a, b) => {
    const offsetA = getCropEarliestActionOffset(a);
    const offsetB = getCropEarliestActionOffset(b);
    if (offsetA !== offsetB)
      return offsetA - offsetB;
    return a.name.localeCompare(b.name);
  });
  const items = sortedCrops.map((crop) => {
    const override = overrideTargets[crop.id] ?? null;
    return calculatePlantsNeeded(crop, familySize, gardenProfile, override);
  });
  const supported = items.filter((i) => i.isSupported);
  const unsupported = items.filter((i) => !i.isSupported).map((i) => i.cropName);
  const totalLinearFt = supported.reduce((sum, i) => sum + (i.linearFeetNeeded ?? 0), 0);
  const totalBedsNeeded = supported.reduce((sum, i) => sum + (i.bedsNeeded ?? 0), 0);
  return {
    items,
    supported,
    unsupportedCrops: unsupported,
    totalLinearFt,
    totalBedsNeeded,
    familySize,
    gardenProfile
  };
}

// test_heirloom_tab.mjs
var cropsData = JSON.parse(import_fs.default.readFileSync("./src/data/crops.json", "utf8"));
var allCrops = cropsData.crops;
var testCrops = allCrops.filter((c) => ["tomato_heirloom_beefsteak", "tomato_sun_sugar", "tomato_brads_atomic_grape"].includes(c.id));
var plan = calculateGardenPlan(testCrops, 5, null);
console.log(JSON.stringify(plan.items, null, 2));
