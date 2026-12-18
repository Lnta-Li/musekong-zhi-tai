// @bun
var __defProp = Object.defineProperty;
var __returnValue = (v) => v;
function __exportSetter(name, newValue) {
  this[name] = __returnValue.bind(null, newValue);
}
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, {
      get: all[name],
      enumerable: true,
      configurable: true,
      set: __exportSetter.bind(all, name)
    });
};

// src/schema.ts
var exports_schema = {};
__export(exports_schema, {
  escalations: () => escalations,
  members: () => members,
  messages: () => messages,
  promptArchives: () => promptArchives,
  quotas: () => quotas,
  settings: () => settings,
  stageEvents: () => stageEvents,
  tasks: () => tasks,
  typingSignals: () => typingSignals
});

// ../node_modules/zod/v4/core/core.js
var _a;
function $constructor(name, initializer, params) {
  function init(inst, def) {
    if (!inst._zod) {
      Object.defineProperty(inst, "_zod", {
        value: {
          def,
          constr: _,
          traits: new Set
        },
        enumerable: false
      });
    }
    if (inst._zod.traits.has(name)) {
      return;
    }
    inst._zod.traits.add(name);
    initializer(inst, def);
    const proto = _.prototype;
    const keys = Object.keys(proto);
    for (let i = 0;i < keys.length; i++) {
      const k = keys[i];
      if (!(k in inst)) {
        inst[k] = proto[k].bind(inst);
      }
    }
  }
  const Parent = params?.Parent ?? Object;

  class Definition extends Parent {
  }
  Object.defineProperty(Definition, "name", { value: name });
  function _(def) {
    var _a;
    const inst = params?.Parent ? new Definition : this;
    init(inst, def);
    (_a = inst._zod).deferred ?? (_a.deferred = []);
    for (const fn of inst._zod.deferred) {
      fn();
    }
    return inst;
  }
  Object.defineProperty(_, "init", { value: init });
  Object.defineProperty(_, Symbol.hasInstance, {
    value: (inst) => {
      if (params?.Parent && inst instanceof params.Parent)
        return true;
      return inst?._zod?.traits?.has(name);
    }
  });
  Object.defineProperty(_, "name", { value: name });
  return _;
}
var $brand = Symbol("zod_brand");

class $ZodAsyncError extends Error {
  constructor() {
    super(`Encountered Promise during synchronous parse. Use .parseAsync() instead.`);
  }
}

class $ZodEncodeError extends Error {
  constructor(name) {
    super(`Encountered unidirectional transform during encode: ${name}`);
    this.name = "ZodEncodeError";
  }
}
(_a = globalThis).__zod_globalConfig ?? (_a.__zod_globalConfig = {});
var globalConfig = globalThis.__zod_globalConfig;
function config(newConfig) {
  if (newConfig)
    Object.assign(globalConfig, newConfig);
  return globalConfig;
}
// ../node_modules/zod/v4/core/util.js
function getEnumValues(entries) {
  const numericValues = Object.values(entries).filter((v) => typeof v === "number");
  const values = Object.entries(entries).filter(([k, _]) => numericValues.indexOf(+k) === -1).map(([_, v]) => v);
  return values;
}
function jsonStringifyReplacer(_, value) {
  if (typeof value === "bigint")
    return value.toString();
  return value;
}
function cached(getter) {
  const set = false;
  return {
    get value() {
      if (!set) {
        const value = getter();
        Object.defineProperty(this, "value", { value });
        return value;
      }
      throw new Error("cached value already set");
    }
  };
}
function nullish(input) {
  return input === null || input === undefined;
}
function cleanRegex(source) {
  const start = source.startsWith("^") ? 1 : 0;
  const end = source.endsWith("$") ? source.length - 1 : source.length;
  return source.slice(start, end);
}
function floatSafeRemainder(val, step) {
  const ratio = val / step;
  const roundedRatio = Math.round(ratio);
  const tolerance = Number.EPSILON * Math.max(Math.abs(ratio), 1);
  if (Math.abs(ratio - roundedRatio) < tolerance)
    return 0;
  return ratio - roundedRatio;
}
var EVALUATING = /* @__PURE__ */ Symbol("evaluating");
function defineLazy(object, key, getter) {
  let value = undefined;
  Object.defineProperty(object, key, {
    get() {
      if (value === EVALUATING) {
        return;
      }
      if (value === undefined) {
        value = EVALUATING;
        value = getter();
      }
      return value;
    },
    set(v) {
      Object.defineProperty(object, key, {
        value: v
      });
    },
    configurable: true
  });
}
function assignProp(target, prop, value) {
  Object.defineProperty(target, prop, {
    value,
    writable: true,
    enumerable: true,
    configurable: true
  });
}
function mergeDefs(...defs) {
  const mergedDescriptors = {};
  for (const def of defs) {
    const descriptors = Object.getOwnPropertyDescriptors(def);
    Object.assign(mergedDescriptors, descriptors);
  }
  return Object.defineProperties({}, mergedDescriptors);
}
function esc(str) {
  return JSON.stringify(str);
}
function slugify(input) {
  return input.toLowerCase().trim().replace(/[^\w\s-]/g, "").replace(/[\s_-]+/g, "-").replace(/^-+|-+$/g, "");
}
var captureStackTrace = "captureStackTrace" in Error ? Error.captureStackTrace : (..._args) => {};
function isObject(data) {
  return typeof data === "object" && data !== null && !Array.isArray(data);
}
var allowsEval = /* @__PURE__ */ cached(() => {
  if (globalConfig.jitless) {
    return false;
  }
  if (typeof navigator !== "undefined" && navigator?.userAgent?.includes("Cloudflare")) {
    return false;
  }
  try {
    const F = Function;
    new F("");
    return true;
  } catch (_) {
    return false;
  }
});
function isPlainObject(o) {
  if (isObject(o) === false)
    return false;
  const ctor = o.constructor;
  if (ctor === undefined)
    return true;
  if (typeof ctor !== "function")
    return true;
  const prot = ctor.prototype;
  if (isObject(prot) === false)
    return false;
  if (Object.prototype.hasOwnProperty.call(prot, "isPrototypeOf") === false) {
    return false;
  }
  return true;
}
function shallowClone(o) {
  if (isPlainObject(o))
    return { ...o };
  if (Array.isArray(o))
    return [...o];
  if (o instanceof Map)
    return new Map(o);
  if (o instanceof Set)
    return new Set(o);
  return o;
}
var propertyKeyTypes = /* @__PURE__ */ new Set(["string", "number", "symbol"]);
function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function clone(inst, def, params) {
  const cl = new inst._zod.constr(def ?? inst._zod.def);
  if (!def || params?.parent)
    cl._zod.parent = inst;
  return cl;
}
function normalizeParams(_params) {
  const params = _params;
  if (!params)
    return {};
  if (typeof params === "string")
    return { error: () => params };
  if (params?.message !== undefined) {
    if (params?.error !== undefined)
      throw new Error("Cannot specify both `message` and `error` params");
    params.error = params.message;
  }
  delete params.message;
  if (typeof params.error === "string")
    return { ...params, error: () => params.error };
  return params;
}
function optionalKeys(shape) {
  return Object.keys(shape).filter((k) => {
    return shape[k]._zod.optin === "optional" && shape[k]._zod.optout === "optional";
  });
}
var NUMBER_FORMAT_RANGES = {
  safeint: [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
  int32: [-2147483648, 2147483647],
  uint32: [0, 4294967295],
  float32: [-340282346638528860000000000000000000000, 340282346638528860000000000000000000000],
  float64: [-Number.MAX_VALUE, Number.MAX_VALUE]
};
function pick(schema, mask) {
  const currDef = schema._zod.def;
  const checks = currDef.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    throw new Error(".pick() cannot be used on object schemas containing refinements");
  }
  const def = mergeDefs(schema._zod.def, {
    get shape() {
      const newShape = {};
      for (const key in mask) {
        if (!(key in currDef.shape)) {
          throw new Error(`Unrecognized key: "${key}"`);
        }
        if (!mask[key])
          continue;
        newShape[key] = currDef.shape[key];
      }
      assignProp(this, "shape", newShape);
      return newShape;
    },
    checks: []
  });
  return clone(schema, def);
}
function omit(schema, mask) {
  const currDef = schema._zod.def;
  const checks = currDef.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    throw new Error(".omit() cannot be used on object schemas containing refinements");
  }
  const def = mergeDefs(schema._zod.def, {
    get shape() {
      const newShape = { ...schema._zod.def.shape };
      for (const key in mask) {
        if (!(key in currDef.shape)) {
          throw new Error(`Unrecognized key: "${key}"`);
        }
        if (!mask[key])
          continue;
        delete newShape[key];
      }
      assignProp(this, "shape", newShape);
      return newShape;
    },
    checks: []
  });
  return clone(schema, def);
}
function extend(schema, shape) {
  if (!isPlainObject(shape)) {
    throw new Error("Invalid input to extend: expected a plain object");
  }
  const checks = schema._zod.def.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    const existingShape = schema._zod.def.shape;
    for (const key in shape) {
      if (Object.getOwnPropertyDescriptor(existingShape, key) !== undefined) {
        throw new Error("Cannot overwrite keys on object schemas containing refinements. Use `.safeExtend()` instead.");
      }
    }
  }
  const def = mergeDefs(schema._zod.def, {
    get shape() {
      const _shape = { ...schema._zod.def.shape, ...shape };
      assignProp(this, "shape", _shape);
      return _shape;
    }
  });
  return clone(schema, def);
}
function safeExtend(schema, shape) {
  if (!isPlainObject(shape)) {
    throw new Error("Invalid input to safeExtend: expected a plain object");
  }
  const def = mergeDefs(schema._zod.def, {
    get shape() {
      const _shape = { ...schema._zod.def.shape, ...shape };
      assignProp(this, "shape", _shape);
      return _shape;
    }
  });
  return clone(schema, def);
}
function merge(a, b) {
  if (a._zod.def.checks?.length) {
    throw new Error(".merge() cannot be used on object schemas containing refinements. Use .safeExtend() instead.");
  }
  const def = mergeDefs(a._zod.def, {
    get shape() {
      const _shape = { ...a._zod.def.shape, ...b._zod.def.shape };
      assignProp(this, "shape", _shape);
      return _shape;
    },
    get catchall() {
      return b._zod.def.catchall;
    },
    checks: b._zod.def.checks ?? []
  });
  return clone(a, def);
}
function partial(Class, schema, mask) {
  const currDef = schema._zod.def;
  const checks = currDef.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    throw new Error(".partial() cannot be used on object schemas containing refinements");
  }
  const def = mergeDefs(schema._zod.def, {
    get shape() {
      const oldShape = schema._zod.def.shape;
      const shape = { ...oldShape };
      if (mask) {
        for (const key in mask) {
          if (!(key in oldShape)) {
            throw new Error(`Unrecognized key: "${key}"`);
          }
          if (!mask[key])
            continue;
          shape[key] = Class ? new Class({
            type: "optional",
            innerType: oldShape[key]
          }) : oldShape[key];
        }
      } else {
        for (const key in oldShape) {
          shape[key] = Class ? new Class({
            type: "optional",
            innerType: oldShape[key]
          }) : oldShape[key];
        }
      }
      assignProp(this, "shape", shape);
      return shape;
    },
    checks: []
  });
  return clone(schema, def);
}
function required(Class, schema, mask) {
  const def = mergeDefs(schema._zod.def, {
    get shape() {
      const oldShape = schema._zod.def.shape;
      const shape = { ...oldShape };
      if (mask) {
        for (const key in mask) {
          if (!(key in shape)) {
            throw new Error(`Unrecognized key: "${key}"`);
          }
          if (!mask[key])
            continue;
          shape[key] = new Class({
            type: "nonoptional",
            innerType: oldShape[key]
          });
        }
      } else {
        for (const key in oldShape) {
          shape[key] = new Class({
            type: "nonoptional",
            innerType: oldShape[key]
          });
        }
      }
      assignProp(this, "shape", shape);
      return shape;
    }
  });
  return clone(schema, def);
}
function aborted(x, startIndex = 0) {
  if (x.aborted === true)
    return true;
  for (let i = startIndex;i < x.issues.length; i++) {
    if (x.issues[i]?.continue !== true) {
      return true;
    }
  }
  return false;
}
function explicitlyAborted(x, startIndex = 0) {
  if (x.aborted === true)
    return true;
  for (let i = startIndex;i < x.issues.length; i++) {
    if (x.issues[i]?.continue === false) {
      return true;
    }
  }
  return false;
}
function prefixIssues(path, issues) {
  return issues.map((iss) => {
    var _a;
    (_a = iss).path ?? (_a.path = []);
    iss.path.unshift(path);
    return iss;
  });
}
function unwrapMessage(message) {
  return typeof message === "string" ? message : message?.message;
}
function finalizeIssue(iss, ctx, config) {
  const message = iss.message ? iss.message : unwrapMessage(iss.inst?._zod.def?.error?.(iss)) ?? unwrapMessage(ctx?.error?.(iss)) ?? unwrapMessage(config.customError?.(iss)) ?? unwrapMessage(config.localeError?.(iss)) ?? "Invalid input";
  const { inst: _inst, continue: _continue, input: _input, ...rest } = iss;
  rest.path ?? (rest.path = []);
  rest.message = message;
  if (ctx?.reportInput) {
    rest.input = _input;
  }
  return rest;
}
function getLengthableOrigin(input) {
  if (Array.isArray(input))
    return "array";
  if (typeof input === "string")
    return "string";
  return "unknown";
}
function issue(...args) {
  const [iss, input, inst] = args;
  if (typeof iss === "string") {
    return {
      message: iss,
      code: "custom",
      input,
      inst
    };
  }
  return { ...iss };
}

// ../node_modules/zod/v4/core/errors.js
var initializer = (inst, def) => {
  inst.name = "$ZodError";
  Object.defineProperty(inst, "_zod", {
    value: inst._zod,
    enumerable: false
  });
  Object.defineProperty(inst, "issues", {
    value: def,
    enumerable: false
  });
  inst.message = JSON.stringify(def, jsonStringifyReplacer, 2);
  Object.defineProperty(inst, "toString", {
    value: () => inst.message,
    enumerable: false
  });
};
var $ZodError = $constructor("$ZodError", initializer);
var $ZodRealError = $constructor("$ZodError", initializer, { Parent: Error });
function flattenError(error, mapper = (issue) => issue.message) {
  const fieldErrors = {};
  const formErrors = [];
  for (const sub of error.issues) {
    if (sub.path.length > 0) {
      fieldErrors[sub.path[0]] = fieldErrors[sub.path[0]] || [];
      fieldErrors[sub.path[0]].push(mapper(sub));
    } else {
      formErrors.push(mapper(sub));
    }
  }
  return { formErrors, fieldErrors };
}
function formatError(error, mapper = (issue) => issue.message) {
  const fieldErrors = { _errors: [] };
  const processError = (error, path = []) => {
    for (const issue of error.issues) {
      if (issue.code === "invalid_union" && issue.errors.length) {
        issue.errors.map((issues) => processError({ issues }, [...path, ...issue.path]));
      } else if (issue.code === "invalid_key") {
        processError({ issues: issue.issues }, [...path, ...issue.path]);
      } else if (issue.code === "invalid_element") {
        processError({ issues: issue.issues }, [...path, ...issue.path]);
      } else {
        const fullpath = [...path, ...issue.path];
        if (fullpath.length === 0) {
          fieldErrors._errors.push(mapper(issue));
        } else {
          let curr = fieldErrors;
          let i = 0;
          while (i < fullpath.length) {
            const el = fullpath[i];
            const terminal = i === fullpath.length - 1;
            if (!terminal) {
              curr[el] = curr[el] || { _errors: [] };
            } else {
              curr[el] = curr[el] || { _errors: [] };
              curr[el]._errors.push(mapper(issue));
            }
            curr = curr[el];
            i++;
          }
        }
      }
    }
  };
  processError(error);
  return fieldErrors;
}

// ../node_modules/zod/v4/core/parse.js
var _parse = (_Err) => (schema, value, _ctx, _params) => {
  const ctx = _ctx ? { ..._ctx, async: false } : { async: false };
  const result = schema._zod.run({ value, issues: [] }, ctx);
  if (result instanceof Promise) {
    throw new $ZodAsyncError;
  }
  if (result.issues.length) {
    const e = new (_params?.Err ?? _Err)(result.issues.map((iss) => finalizeIssue(iss, ctx, config())));
    captureStackTrace(e, _params?.callee);
    throw e;
  }
  return result.value;
};
var _parseAsync = (_Err) => async (schema, value, _ctx, params) => {
  const ctx = _ctx ? { ..._ctx, async: true } : { async: true };
  let result = schema._zod.run({ value, issues: [] }, ctx);
  if (result instanceof Promise)
    result = await result;
  if (result.issues.length) {
    const e = new (params?.Err ?? _Err)(result.issues.map((iss) => finalizeIssue(iss, ctx, config())));
    captureStackTrace(e, params?.callee);
    throw e;
  }
  return result.value;
};
var _safeParse = (_Err) => (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, async: false } : { async: false };
  const result = schema._zod.run({ value, issues: [] }, ctx);
  if (result instanceof Promise) {
    throw new $ZodAsyncError;
  }
  return result.issues.length ? {
    success: false,
    error: new (_Err ?? $ZodError)(result.issues.map((iss) => finalizeIssue(iss, ctx, config())))
  } : { success: true, data: result.value };
};
var safeParse = /* @__PURE__ */ _safeParse($ZodRealError);
var _safeParseAsync = (_Err) => async (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, async: true } : { async: true };
  let result = schema._zod.run({ value, issues: [] }, ctx);
  if (result instanceof Promise)
    result = await result;
  return result.issues.length ? {
    success: false,
    error: new _Err(result.issues.map((iss) => finalizeIssue(iss, ctx, config())))
  } : { success: true, data: result.value };
};
var safeParseAsync = /* @__PURE__ */ _safeParseAsync($ZodRealError);
var _encode = (_Err) => (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, direction: "backward" } : { direction: "backward" };
  return _parse(_Err)(schema, value, ctx);
};
var _decode = (_Err) => (schema, value, _ctx) => {
  return _parse(_Err)(schema, value, _ctx);
};
var _encodeAsync = (_Err) => async (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, direction: "backward" } : { direction: "backward" };
  return _parseAsync(_Err)(schema, value, ctx);
};
var _decodeAsync = (_Err) => async (schema, value, _ctx) => {
  return _parseAsync(_Err)(schema, value, _ctx);
};
var _safeEncode = (_Err) => (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, direction: "backward" } : { direction: "backward" };
  return _safeParse(_Err)(schema, value, ctx);
};
var _safeDecode = (_Err) => (schema, value, _ctx) => {
  return _safeParse(_Err)(schema, value, _ctx);
};
var _safeEncodeAsync = (_Err) => async (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, direction: "backward" } : { direction: "backward" };
  return _safeParseAsync(_Err)(schema, value, ctx);
};
var _safeDecodeAsync = (_Err) => async (schema, value, _ctx) => {
  return _safeParseAsync(_Err)(schema, value, _ctx);
};
// ../node_modules/zod/v4/core/regexes.js
var cuid = /^[cC][0-9a-z]{6,}$/;
var cuid2 = /^[0-9a-z]+$/;
var ulid = /^[0-9A-HJKMNP-TV-Za-hjkmnp-tv-z]{26}$/;
var xid = /^[0-9a-vA-V]{20}$/;
var ksuid = /^[A-Za-z0-9]{27}$/;
var nanoid = /^[a-zA-Z0-9_-]{21}$/;
var duration = /^P(?:(\d+W)|(?!.*W)(?=\d|T\d)(\d+Y)?(\d+M)?(\d+D)?(T(?=\d)(\d+H)?(\d+M)?(\d+([.,]\d+)?S)?)?)$/;
var guid = /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$/;
var uuid = (version) => {
  if (!version)
    return /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/;
  return new RegExp(`^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-${version}[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12})$`);
};
var email = /^(?!\.)(?!.*\.\.)([A-Za-z0-9_'+\-\.]*)[A-Za-z0-9_+-]@([A-Za-z0-9][A-Za-z0-9\-]*\.)+[A-Za-z]{2,}$/;
var _emoji = `^(\\p{Extended_Pictographic}|\\p{Emoji_Component})+$`;
function emoji() {
  return new RegExp(_emoji, "u");
}
var ipv4 = /^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])$/;
var ipv6 = /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))$/;
var cidrv4 = /^((25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\/([0-9]|[1-2][0-9]|3[0-2])$/;
var cidrv6 = /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|::|([0-9a-fA-F]{1,4})?::([0-9a-fA-F]{1,4}:?){0,6})\/(12[0-8]|1[01][0-9]|[1-9]?[0-9])$/;
var base64 = /^$|^(?:[0-9a-zA-Z+/]{4})*(?:(?:[0-9a-zA-Z+/]{2}==)|(?:[0-9a-zA-Z+/]{3}=))?$/;
var base64url = /^[A-Za-z0-9_-]*$/;
var httpProtocol = /^https?$/;
var e164 = /^\+[1-9]\d{6,14}$/;
var dateSource = `(?:(?:\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\d|30)|(?:02)-(?:0[1-9]|1\\d|2[0-8])))`;
var date = /* @__PURE__ */ new RegExp(`^${dateSource}$`);
function timeSource(args) {
  const hhmm = `(?:[01]\\d|2[0-3]):[0-5]\\d`;
  const regex = typeof args.precision === "number" ? args.precision === -1 ? `${hhmm}` : args.precision === 0 ? `${hhmm}:[0-5]\\d` : `${hhmm}:[0-5]\\d\\.\\d{${args.precision}}` : `${hhmm}(?::[0-5]\\d(?:\\.\\d+)?)?`;
  return regex;
}
function time(args) {
  return new RegExp(`^${timeSource(args)}$`);
}
function datetime(args) {
  const time = timeSource({ precision: args.precision });
  const opts = ["Z"];
  if (args.local)
    opts.push("");
  if (args.offset)
    opts.push(`([+-](?:[01]\\d|2[0-3]):[0-5]\\d)`);
  const timeRegex = `${time}(?:${opts.join("|")})`;
  return new RegExp(`^${dateSource}T(?:${timeRegex})$`);
}
var string = (params) => {
  const regex = params ? `[\\s\\S]{${params?.minimum ?? 0},${params?.maximum ?? ""}}` : `[\\s\\S]*`;
  return new RegExp(`^${regex}$`);
};
var integer = /^-?\d+$/;
var number = /^-?\d+(?:\.\d+)?$/;
var boolean = /^(?:true|false)$/i;
var _null = /^null$/i;
var lowercase = /^[^A-Z]*$/;
var uppercase = /^[^a-z]*$/;

// ../node_modules/zod/v4/core/checks.js
var $ZodCheck = /* @__PURE__ */ $constructor("$ZodCheck", (inst, def) => {
  var _a;
  inst._zod ?? (inst._zod = {});
  inst._zod.def = def;
  (_a = inst._zod).onattach ?? (_a.onattach = []);
});
var numericOriginMap = {
  number: "number",
  bigint: "bigint",
  object: "date"
};
var $ZodCheckLessThan = /* @__PURE__ */ $constructor("$ZodCheckLessThan", (inst, def) => {
  $ZodCheck.init(inst, def);
  const origin = numericOriginMap[typeof def.value];
  inst._zod.onattach.push((inst) => {
    const bag = inst._zod.bag;
    const curr = (def.inclusive ? bag.maximum : bag.exclusiveMaximum) ?? Number.POSITIVE_INFINITY;
    if (def.value < curr) {
      if (def.inclusive)
        bag.maximum = def.value;
      else
        bag.exclusiveMaximum = def.value;
    }
  });
  inst._zod.check = (payload) => {
    if (def.inclusive ? payload.value <= def.value : payload.value < def.value) {
      return;
    }
    payload.issues.push({
      origin,
      code: "too_big",
      maximum: typeof def.value === "object" ? def.value.getTime() : def.value,
      input: payload.value,
      inclusive: def.inclusive,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckGreaterThan = /* @__PURE__ */ $constructor("$ZodCheckGreaterThan", (inst, def) => {
  $ZodCheck.init(inst, def);
  const origin = numericOriginMap[typeof def.value];
  inst._zod.onattach.push((inst) => {
    const bag = inst._zod.bag;
    const curr = (def.inclusive ? bag.minimum : bag.exclusiveMinimum) ?? Number.NEGATIVE_INFINITY;
    if (def.value > curr) {
      if (def.inclusive)
        bag.minimum = def.value;
      else
        bag.exclusiveMinimum = def.value;
    }
  });
  inst._zod.check = (payload) => {
    if (def.inclusive ? payload.value >= def.value : payload.value > def.value) {
      return;
    }
    payload.issues.push({
      origin,
      code: "too_small",
      minimum: typeof def.value === "object" ? def.value.getTime() : def.value,
      input: payload.value,
      inclusive: def.inclusive,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckMultipleOf = /* @__PURE__ */ $constructor("$ZodCheckMultipleOf", (inst, def) => {
  $ZodCheck.init(inst, def);
  inst._zod.onattach.push((inst) => {
    var _a;
    (_a = inst._zod.bag).multipleOf ?? (_a.multipleOf = def.value);
  });
  inst._zod.check = (payload) => {
    if (typeof payload.value !== typeof def.value)
      throw new Error("Cannot mix number and bigint in multiple_of check.");
    const isMultiple = typeof payload.value === "bigint" ? payload.value % def.value === BigInt(0) : floatSafeRemainder(payload.value, def.value) === 0;
    if (isMultiple)
      return;
    payload.issues.push({
      origin: typeof payload.value,
      code: "not_multiple_of",
      divisor: def.value,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckNumberFormat = /* @__PURE__ */ $constructor("$ZodCheckNumberFormat", (inst, def) => {
  $ZodCheck.init(inst, def);
  def.format = def.format || "float64";
  const isInt = def.format?.includes("int");
  const origin = isInt ? "int" : "number";
  const [minimum, maximum] = NUMBER_FORMAT_RANGES[def.format];
  inst._zod.onattach.push((inst) => {
    const bag = inst._zod.bag;
    bag.format = def.format;
    bag.minimum = minimum;
    bag.maximum = maximum;
    if (isInt)
      bag.pattern = integer;
  });
  inst._zod.check = (payload) => {
    const input = payload.value;
    if (isInt) {
      if (!Number.isInteger(input)) {
        payload.issues.push({
          expected: origin,
          format: def.format,
          code: "invalid_type",
          continue: false,
          input,
          inst
        });
        return;
      }
      if (!Number.isSafeInteger(input)) {
        if (input > 0) {
          payload.issues.push({
            input,
            code: "too_big",
            maximum: Number.MAX_SAFE_INTEGER,
            note: "Integers must be within the safe integer range.",
            inst,
            origin,
            inclusive: true,
            continue: !def.abort
          });
        } else {
          payload.issues.push({
            input,
            code: "too_small",
            minimum: Number.MIN_SAFE_INTEGER,
            note: "Integers must be within the safe integer range.",
            inst,
            origin,
            inclusive: true,
            continue: !def.abort
          });
        }
        return;
      }
    }
    if (input < minimum) {
      payload.issues.push({
        origin: "number",
        input,
        code: "too_small",
        minimum,
        inclusive: true,
        inst,
        continue: !def.abort
      });
    }
    if (input > maximum) {
      payload.issues.push({
        origin: "number",
        input,
        code: "too_big",
        maximum,
        inclusive: true,
        inst,
        continue: !def.abort
      });
    }
  };
});
var $ZodCheckMaxLength = /* @__PURE__ */ $constructor("$ZodCheckMaxLength", (inst, def) => {
  var _a;
  $ZodCheck.init(inst, def);
  (_a = inst._zod.def).when ?? (_a.when = (payload) => {
    const val = payload.value;
    return !nullish(val) && val.length !== undefined;
  });
  inst._zod.onattach.push((inst) => {
    const curr = inst._zod.bag.maximum ?? Number.POSITIVE_INFINITY;
    if (def.maximum < curr)
      inst._zod.bag.maximum = def.maximum;
  });
  inst._zod.check = (payload) => {
    const input = payload.value;
    const length = input.length;
    if (length <= def.maximum)
      return;
    const origin = getLengthableOrigin(input);
    payload.issues.push({
      origin,
      code: "too_big",
      maximum: def.maximum,
      inclusive: true,
      input,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckMinLength = /* @__PURE__ */ $constructor("$ZodCheckMinLength", (inst, def) => {
  var _a;
  $ZodCheck.init(inst, def);
  (_a = inst._zod.def).when ?? (_a.when = (payload) => {
    const val = payload.value;
    return !nullish(val) && val.length !== undefined;
  });
  inst._zod.onattach.push((inst) => {
    const curr = inst._zod.bag.minimum ?? Number.NEGATIVE_INFINITY;
    if (def.minimum > curr)
      inst._zod.bag.minimum = def.minimum;
  });
  inst._zod.check = (payload) => {
    const input = payload.value;
    const length = input.length;
    if (length >= def.minimum)
      return;
    const origin = getLengthableOrigin(input);
    payload.issues.push({
      origin,
      code: "too_small",
      minimum: def.minimum,
      inclusive: true,
      input,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckLengthEquals = /* @__PURE__ */ $constructor("$ZodCheckLengthEquals", (inst, def) => {
  var _a;
  $ZodCheck.init(inst, def);
  (_a = inst._zod.def).when ?? (_a.when = (payload) => {
    const val = payload.value;
    return !nullish(val) && val.length !== undefined;
  });
  inst._zod.onattach.push((inst) => {
    const bag = inst._zod.bag;
    bag.minimum = def.length;
    bag.maximum = def.length;
    bag.length = def.length;
  });
  inst._zod.check = (payload) => {
    const input = payload.value;
    const length = input.length;
    if (length === def.length)
      return;
    const origin = getLengthableOrigin(input);
    const tooBig = length > def.length;
    payload.issues.push({
      origin,
      ...tooBig ? { code: "too_big", maximum: def.length } : { code: "too_small", minimum: def.length },
      inclusive: true,
      exact: true,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckStringFormat = /* @__PURE__ */ $constructor("$ZodCheckStringFormat", (inst, def) => {
  var _a, _b;
  $ZodCheck.init(inst, def);
  inst._zod.onattach.push((inst) => {
    const bag = inst._zod.bag;
    bag.format = def.format;
    if (def.pattern) {
      bag.patterns ?? (bag.patterns = new Set);
      bag.patterns.add(def.pattern);
    }
  });
  if (def.pattern)
    (_a = inst._zod).check ?? (_a.check = (payload) => {
      def.pattern.lastIndex = 0;
      if (def.pattern.test(payload.value))
        return;
      payload.issues.push({
        origin: "string",
        code: "invalid_format",
        format: def.format,
        input: payload.value,
        ...def.pattern ? { pattern: def.pattern.toString() } : {},
        inst,
        continue: !def.abort
      });
    });
  else
    (_b = inst._zod).check ?? (_b.check = () => {});
});
var $ZodCheckRegex = /* @__PURE__ */ $constructor("$ZodCheckRegex", (inst, def) => {
  $ZodCheckStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    def.pattern.lastIndex = 0;
    if (def.pattern.test(payload.value))
      return;
    payload.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "regex",
      input: payload.value,
      pattern: def.pattern.toString(),
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckLowerCase = /* @__PURE__ */ $constructor("$ZodCheckLowerCase", (inst, def) => {
  def.pattern ?? (def.pattern = lowercase);
  $ZodCheckStringFormat.init(inst, def);
});
var $ZodCheckUpperCase = /* @__PURE__ */ $constructor("$ZodCheckUpperCase", (inst, def) => {
  def.pattern ?? (def.pattern = uppercase);
  $ZodCheckStringFormat.init(inst, def);
});
var $ZodCheckIncludes = /* @__PURE__ */ $constructor("$ZodCheckIncludes", (inst, def) => {
  $ZodCheck.init(inst, def);
  const escapedRegex = escapeRegex(def.includes);
  const pattern = new RegExp(typeof def.position === "number" ? `^.{${def.position}}${escapedRegex}` : escapedRegex);
  def.pattern = pattern;
  inst._zod.onattach.push((inst) => {
    const bag = inst._zod.bag;
    bag.patterns ?? (bag.patterns = new Set);
    bag.patterns.add(pattern);
  });
  inst._zod.check = (payload) => {
    if (payload.value.includes(def.includes, def.position))
      return;
    payload.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "includes",
      includes: def.includes,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckStartsWith = /* @__PURE__ */ $constructor("$ZodCheckStartsWith", (inst, def) => {
  $ZodCheck.init(inst, def);
  const pattern = new RegExp(`^${escapeRegex(def.prefix)}.*`);
  def.pattern ?? (def.pattern = pattern);
  inst._zod.onattach.push((inst) => {
    const bag = inst._zod.bag;
    bag.patterns ?? (bag.patterns = new Set);
    bag.patterns.add(pattern);
  });
  inst._zod.check = (payload) => {
    if (payload.value.startsWith(def.prefix))
      return;
    payload.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "starts_with",
      prefix: def.prefix,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckEndsWith = /* @__PURE__ */ $constructor("$ZodCheckEndsWith", (inst, def) => {
  $ZodCheck.init(inst, def);
  const pattern = new RegExp(`.*${escapeRegex(def.suffix)}$`);
  def.pattern ?? (def.pattern = pattern);
  inst._zod.onattach.push((inst) => {
    const bag = inst._zod.bag;
    bag.patterns ?? (bag.patterns = new Set);
    bag.patterns.add(pattern);
  });
  inst._zod.check = (payload) => {
    if (payload.value.endsWith(def.suffix))
      return;
    payload.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "ends_with",
      suffix: def.suffix,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckOverwrite = /* @__PURE__ */ $constructor("$ZodCheckOverwrite", (inst, def) => {
  $ZodCheck.init(inst, def);
  inst._zod.check = (payload) => {
    payload.value = def.tx(payload.value);
  };
});

// ../node_modules/zod/v4/core/doc.js
class Doc {
  constructor(args = []) {
    this.content = [];
    this.indent = 0;
    if (this)
      this.args = args;
  }
  indented(fn) {
    this.indent += 1;
    fn(this);
    this.indent -= 1;
  }
  write(arg) {
    if (typeof arg === "function") {
      arg(this, { execution: "sync" });
      arg(this, { execution: "async" });
      return;
    }
    const content = arg;
    const lines = content.split(`
`).filter((x) => x);
    const minIndent = Math.min(...lines.map((x) => x.length - x.trimStart().length));
    const dedented = lines.map((x) => x.slice(minIndent)).map((x) => " ".repeat(this.indent * 2) + x);
    for (const line of dedented) {
      this.content.push(line);
    }
  }
  compile() {
    const F = Function;
    const args = this?.args;
    const content = this?.content ?? [``];
    const lines = [...content.map((x) => `  ${x}`)];
    return new F(...args, lines.join(`
`));
  }
}

// ../node_modules/zod/v4/core/versions.js
var version = {
  major: 4,
  minor: 4,
  patch: 3
};

// ../node_modules/zod/v4/core/schemas.js
var $ZodType = /* @__PURE__ */ $constructor("$ZodType", (inst, def) => {
  var _a;
  inst ?? (inst = {});
  inst._zod.def = def;
  inst._zod.bag = inst._zod.bag || {};
  inst._zod.version = version;
  const checks = [...inst._zod.def.checks ?? []];
  if (inst._zod.traits.has("$ZodCheck")) {
    checks.unshift(inst);
  }
  for (const ch of checks) {
    for (const fn of ch._zod.onattach) {
      fn(inst);
    }
  }
  if (checks.length === 0) {
    (_a = inst._zod).deferred ?? (_a.deferred = []);
    inst._zod.deferred?.push(() => {
      inst._zod.run = inst._zod.parse;
    });
  } else {
    const runChecks = (payload, checks, ctx) => {
      let isAborted = aborted(payload);
      let asyncResult;
      for (const ch of checks) {
        if (ch._zod.def.when) {
          if (explicitlyAborted(payload))
            continue;
          const shouldRun = ch._zod.def.when(payload);
          if (!shouldRun)
            continue;
        } else if (isAborted) {
          continue;
        }
        const currLen = payload.issues.length;
        const _ = ch._zod.check(payload);
        if (_ instanceof Promise && ctx?.async === false) {
          throw new $ZodAsyncError;
        }
        if (asyncResult || _ instanceof Promise) {
          asyncResult = (asyncResult ?? Promise.resolve()).then(async () => {
            await _;
            const nextLen = payload.issues.length;
            if (nextLen === currLen)
              return;
            if (!isAborted)
              isAborted = aborted(payload, currLen);
          });
        } else {
          const nextLen = payload.issues.length;
          if (nextLen === currLen)
            continue;
          if (!isAborted)
            isAborted = aborted(payload, currLen);
        }
      }
      if (asyncResult) {
        return asyncResult.then(() => {
          return payload;
        });
      }
      return payload;
    };
    const handleCanaryResult = (canary, payload, ctx) => {
      if (aborted(canary)) {
        canary.aborted = true;
        return canary;
      }
      const checkResult = runChecks(payload, checks, ctx);
      if (checkResult instanceof Promise) {
        if (ctx.async === false)
          throw new $ZodAsyncError;
        return checkResult.then((checkResult) => inst._zod.parse(checkResult, ctx));
      }
      return inst._zod.parse(checkResult, ctx);
    };
    inst._zod.run = (payload, ctx) => {
      if (ctx.skipChecks) {
        return inst._zod.parse(payload, ctx);
      }
      if (ctx.direction === "backward") {
        const canary = inst._zod.parse({ value: payload.value, issues: [] }, { ...ctx, skipChecks: true });
        if (canary instanceof Promise) {
          return canary.then((canary) => {
            return handleCanaryResult(canary, payload, ctx);
          });
        }
        return handleCanaryResult(canary, payload, ctx);
      }
      const result = inst._zod.parse(payload, ctx);
      if (result instanceof Promise) {
        if (ctx.async === false)
          throw new $ZodAsyncError;
        return result.then((result) => runChecks(result, checks, ctx));
      }
      return runChecks(result, checks, ctx);
    };
  }
  defineLazy(inst, "~standard", () => ({
    validate: (value) => {
      try {
        const r = safeParse(inst, value);
        return r.success ? { value: r.data } : { issues: r.error?.issues };
      } catch (_) {
        return safeParseAsync(inst, value).then((r) => r.success ? { value: r.data } : { issues: r.error?.issues });
      }
    },
    vendor: "zod",
    version: 1
  }));
});
var $ZodString = /* @__PURE__ */ $constructor("$ZodString", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = [...inst?._zod.bag?.patterns ?? []].pop() ?? string(inst._zod.bag);
  inst._zod.parse = (payload, _) => {
    if (def.coerce)
      try {
        payload.value = String(payload.value);
      } catch (_) {}
    if (typeof payload.value === "string")
      return payload;
    payload.issues.push({
      expected: "string",
      code: "invalid_type",
      input: payload.value,
      inst
    });
    return payload;
  };
});
var $ZodStringFormat = /* @__PURE__ */ $constructor("$ZodStringFormat", (inst, def) => {
  $ZodCheckStringFormat.init(inst, def);
  $ZodString.init(inst, def);
});
var $ZodGUID = /* @__PURE__ */ $constructor("$ZodGUID", (inst, def) => {
  def.pattern ?? (def.pattern = guid);
  $ZodStringFormat.init(inst, def);
});
var $ZodUUID = /* @__PURE__ */ $constructor("$ZodUUID", (inst, def) => {
  if (def.version) {
    const versionMap = {
      v1: 1,
      v2: 2,
      v3: 3,
      v4: 4,
      v5: 5,
      v6: 6,
      v7: 7,
      v8: 8
    };
    const v = versionMap[def.version];
    if (v === undefined)
      throw new Error(`Invalid UUID version: "${def.version}"`);
    def.pattern ?? (def.pattern = uuid(v));
  } else
    def.pattern ?? (def.pattern = uuid());
  $ZodStringFormat.init(inst, def);
});
var $ZodEmail = /* @__PURE__ */ $constructor("$ZodEmail", (inst, def) => {
  def.pattern ?? (def.pattern = email);
  $ZodStringFormat.init(inst, def);
});
var $ZodURL = /* @__PURE__ */ $constructor("$ZodURL", (inst, def) => {
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    try {
      const trimmed = payload.value.trim();
      if (!def.normalize && def.protocol?.source === httpProtocol.source) {
        if (!/^https?:\/\//i.test(trimmed)) {
          payload.issues.push({
            code: "invalid_format",
            format: "url",
            note: "Invalid URL format",
            input: payload.value,
            inst,
            continue: !def.abort
          });
          return;
        }
      }
      const url = new URL(trimmed);
      if (def.hostname) {
        def.hostname.lastIndex = 0;
        if (!def.hostname.test(url.hostname)) {
          payload.issues.push({
            code: "invalid_format",
            format: "url",
            note: "Invalid hostname",
            pattern: def.hostname.source,
            input: payload.value,
            inst,
            continue: !def.abort
          });
        }
      }
      if (def.protocol) {
        def.protocol.lastIndex = 0;
        if (!def.protocol.test(url.protocol.endsWith(":") ? url.protocol.slice(0, -1) : url.protocol)) {
          payload.issues.push({
            code: "invalid_format",
            format: "url",
            note: "Invalid protocol",
            pattern: def.protocol.source,
            input: payload.value,
            inst,
            continue: !def.abort
          });
        }
      }
      if (def.normalize) {
        payload.value = url.href;
      } else {
        payload.value = trimmed;
      }
      return;
    } catch (_) {
      payload.issues.push({
        code: "invalid_format",
        format: "url",
        input: payload.value,
        inst,
        continue: !def.abort
      });
    }
  };
});
var $ZodEmoji = /* @__PURE__ */ $constructor("$ZodEmoji", (inst, def) => {
  def.pattern ?? (def.pattern = emoji());
  $ZodStringFormat.init(inst, def);
});
var $ZodNanoID = /* @__PURE__ */ $constructor("$ZodNanoID", (inst, def) => {
  def.pattern ?? (def.pattern = nanoid);
  $ZodStringFormat.init(inst, def);
});
var $ZodCUID = /* @__PURE__ */ $constructor("$ZodCUID", (inst, def) => {
  def.pattern ?? (def.pattern = cuid);
  $ZodStringFormat.init(inst, def);
});
var $ZodCUID2 = /* @__PURE__ */ $constructor("$ZodCUID2", (inst, def) => {
  def.pattern ?? (def.pattern = cuid2);
  $ZodStringFormat.init(inst, def);
});
var $ZodULID = /* @__PURE__ */ $constructor("$ZodULID", (inst, def) => {
  def.pattern ?? (def.pattern = ulid);
  $ZodStringFormat.init(inst, def);
});
var $ZodXID = /* @__PURE__ */ $constructor("$ZodXID", (inst, def) => {
  def.pattern ?? (def.pattern = xid);
  $ZodStringFormat.init(inst, def);
});
var $ZodKSUID = /* @__PURE__ */ $constructor("$ZodKSUID", (inst, def) => {
  def.pattern ?? (def.pattern = ksuid);
  $ZodStringFormat.init(inst, def);
});
var $ZodISODateTime = /* @__PURE__ */ $constructor("$ZodISODateTime", (inst, def) => {
  def.pattern ?? (def.pattern = datetime(def));
  $ZodStringFormat.init(inst, def);
});
var $ZodISODate = /* @__PURE__ */ $constructor("$ZodISODate", (inst, def) => {
  def.pattern ?? (def.pattern = date);
  $ZodStringFormat.init(inst, def);
});
var $ZodISOTime = /* @__PURE__ */ $constructor("$ZodISOTime", (inst, def) => {
  def.pattern ?? (def.pattern = time(def));
  $ZodStringFormat.init(inst, def);
});
var $ZodISODuration = /* @__PURE__ */ $constructor("$ZodISODuration", (inst, def) => {
  def.pattern ?? (def.pattern = duration);
  $ZodStringFormat.init(inst, def);
});
var $ZodIPv4 = /* @__PURE__ */ $constructor("$ZodIPv4", (inst, def) => {
  def.pattern ?? (def.pattern = ipv4);
  $ZodStringFormat.init(inst, def);
  inst._zod.bag.format = `ipv4`;
});
var $ZodIPv6 = /* @__PURE__ */ $constructor("$ZodIPv6", (inst, def) => {
  def.pattern ?? (def.pattern = ipv6);
  $ZodStringFormat.init(inst, def);
  inst._zod.bag.format = `ipv6`;
  inst._zod.check = (payload) => {
    try {
      new URL(`http://[${payload.value}]`);
    } catch {
      payload.issues.push({
        code: "invalid_format",
        format: "ipv6",
        input: payload.value,
        inst,
        continue: !def.abort
      });
    }
  };
});
var $ZodCIDRv4 = /* @__PURE__ */ $constructor("$ZodCIDRv4", (inst, def) => {
  def.pattern ?? (def.pattern = cidrv4);
  $ZodStringFormat.init(inst, def);
});
var $ZodCIDRv6 = /* @__PURE__ */ $constructor("$ZodCIDRv6", (inst, def) => {
  def.pattern ?? (def.pattern = cidrv6);
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    const parts = payload.value.split("/");
    try {
      if (parts.length !== 2)
        throw new Error;
      const [address, prefix] = parts;
      if (!prefix)
        throw new Error;
      const prefixNum = Number(prefix);
      if (`${prefixNum}` !== prefix)
        throw new Error;
      if (prefixNum < 0 || prefixNum > 128)
        throw new Error;
      new URL(`http://[${address}]`);
    } catch {
      payload.issues.push({
        code: "invalid_format",
        format: "cidrv6",
        input: payload.value,
        inst,
        continue: !def.abort
      });
    }
  };
});
function isValidBase64(data) {
  if (data === "")
    return true;
  if (/\s/.test(data))
    return false;
  if (data.length % 4 !== 0)
    return false;
  try {
    atob(data);
    return true;
  } catch {
    return false;
  }
}
var $ZodBase64 = /* @__PURE__ */ $constructor("$ZodBase64", (inst, def) => {
  def.pattern ?? (def.pattern = base64);
  $ZodStringFormat.init(inst, def);
  inst._zod.bag.contentEncoding = "base64";
  inst._zod.check = (payload) => {
    if (isValidBase64(payload.value))
      return;
    payload.issues.push({
      code: "invalid_format",
      format: "base64",
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
function isValidBase64URL(data) {
  if (!base64url.test(data))
    return false;
  const base64 = data.replace(/[-_]/g, (c) => c === "-" ? "+" : "/");
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
  return isValidBase64(padded);
}
var $ZodBase64URL = /* @__PURE__ */ $constructor("$ZodBase64URL", (inst, def) => {
  def.pattern ?? (def.pattern = base64url);
  $ZodStringFormat.init(inst, def);
  inst._zod.bag.contentEncoding = "base64url";
  inst._zod.check = (payload) => {
    if (isValidBase64URL(payload.value))
      return;
    payload.issues.push({
      code: "invalid_format",
      format: "base64url",
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodE164 = /* @__PURE__ */ $constructor("$ZodE164", (inst, def) => {
  def.pattern ?? (def.pattern = e164);
  $ZodStringFormat.init(inst, def);
});
function isValidJWT(token, algorithm = null) {
  try {
    const tokensParts = token.split(".");
    if (tokensParts.length !== 3)
      return false;
    const [header] = tokensParts;
    if (!header)
      return false;
    const parsedHeader = JSON.parse(atob(header));
    if ("typ" in parsedHeader && parsedHeader?.typ !== "JWT")
      return false;
    if (!parsedHeader.alg)
      return false;
    if (algorithm && (!("alg" in parsedHeader) || parsedHeader.alg !== algorithm))
      return false;
    return true;
  } catch {
    return false;
  }
}
var $ZodJWT = /* @__PURE__ */ $constructor("$ZodJWT", (inst, def) => {
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (isValidJWT(payload.value, def.alg))
      return;
    payload.issues.push({
      code: "invalid_format",
      format: "jwt",
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodNumber = /* @__PURE__ */ $constructor("$ZodNumber", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = inst._zod.bag.pattern ?? number;
  inst._zod.parse = (payload, _ctx) => {
    if (def.coerce)
      try {
        payload.value = Number(payload.value);
      } catch (_) {}
    const input = payload.value;
    if (typeof input === "number" && !Number.isNaN(input) && Number.isFinite(input)) {
      return payload;
    }
    const received = typeof input === "number" ? Number.isNaN(input) ? "NaN" : !Number.isFinite(input) ? "Infinity" : undefined : undefined;
    payload.issues.push({
      expected: "number",
      code: "invalid_type",
      input,
      inst,
      ...received ? { received } : {}
    });
    return payload;
  };
});
var $ZodNumberFormat = /* @__PURE__ */ $constructor("$ZodNumberFormat", (inst, def) => {
  $ZodCheckNumberFormat.init(inst, def);
  $ZodNumber.init(inst, def);
});
var $ZodBoolean = /* @__PURE__ */ $constructor("$ZodBoolean", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = boolean;
  inst._zod.parse = (payload, _ctx) => {
    if (def.coerce)
      try {
        payload.value = Boolean(payload.value);
      } catch (_) {}
    const input = payload.value;
    if (typeof input === "boolean")
      return payload;
    payload.issues.push({
      expected: "boolean",
      code: "invalid_type",
      input,
      inst
    });
    return payload;
  };
});
var $ZodNull = /* @__PURE__ */ $constructor("$ZodNull", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = _null;
  inst._zod.values = new Set([null]);
  inst._zod.parse = (payload, _ctx) => {
    const input = payload.value;
    if (input === null)
      return payload;
    payload.issues.push({
      expected: "null",
      code: "invalid_type",
      input,
      inst
    });
    return payload;
  };
});
var $ZodUnknown = /* @__PURE__ */ $constructor("$ZodUnknown", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.parse = (payload) => payload;
});
var $ZodNever = /* @__PURE__ */ $constructor("$ZodNever", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.parse = (payload, _ctx) => {
    payload.issues.push({
      expected: "never",
      code: "invalid_type",
      input: payload.value,
      inst
    });
    return payload;
  };
});
function handleArrayResult(result, final, index) {
  if (result.issues.length) {
    final.issues.push(...prefixIssues(index, result.issues));
  }
  final.value[index] = result.value;
}
var $ZodArray = /* @__PURE__ */ $constructor("$ZodArray", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.parse = (payload, ctx) => {
    const input = payload.value;
    if (!Array.isArray(input)) {
      payload.issues.push({
        expected: "array",
        code: "invalid_type",
        input,
        inst
      });
      return payload;
    }
    payload.value = Array(input.length);
    const proms = [];
    for (let i = 0;i < input.length; i++) {
      const item = input[i];
      const result = def.element._zod.run({
        value: item,
        issues: []
      }, ctx);
      if (result instanceof Promise) {
        proms.push(result.then((result) => handleArrayResult(result, payload, i)));
      } else {
        handleArrayResult(result, payload, i);
      }
    }
    if (proms.length) {
      return Promise.all(proms).then(() => payload);
    }
    return payload;
  };
});
function handlePropertyResult(result, final, key, input, isOptionalIn, isOptionalOut) {
  const isPresent = key in input;
  if (result.issues.length) {
    if (isOptionalIn && isOptionalOut && !isPresent) {
      return;
    }
    final.issues.push(...prefixIssues(key, result.issues));
  }
  if (!isPresent && !isOptionalIn) {
    if (!result.issues.length) {
      final.issues.push({
        code: "invalid_type",
        expected: "nonoptional",
        input: undefined,
        path: [key]
      });
    }
    return;
  }
  if (result.value === undefined) {
    if (isPresent) {
      final.value[key] = undefined;
    }
  } else {
    final.value[key] = result.value;
  }
}
function normalizeDef(def) {
  const keys = Object.keys(def.shape);
  for (const k of keys) {
    if (!def.shape?.[k]?._zod?.traits?.has("$ZodType")) {
      throw new Error(`Invalid element at key "${k}": expected a Zod schema`);
    }
  }
  const okeys = optionalKeys(def.shape);
  return {
    ...def,
    keys,
    keySet: new Set(keys),
    numKeys: keys.length,
    optionalKeys: new Set(okeys)
  };
}
function handleCatchall(proms, input, payload, ctx, def, inst) {
  const unrecognized = [];
  const keySet = def.keySet;
  const _catchall = def.catchall._zod;
  const t = _catchall.def.type;
  const isOptionalIn = _catchall.optin === "optional";
  const isOptionalOut = _catchall.optout === "optional";
  for (const key in input) {
    if (key === "__proto__")
      continue;
    if (keySet.has(key))
      continue;
    if (t === "never") {
      unrecognized.push(key);
      continue;
    }
    const r = _catchall.run({ value: input[key], issues: [] }, ctx);
    if (r instanceof Promise) {
      proms.push(r.then((r) => handlePropertyResult(r, payload, key, input, isOptionalIn, isOptionalOut)));
    } else {
      handlePropertyResult(r, payload, key, input, isOptionalIn, isOptionalOut);
    }
  }
  if (unrecognized.length) {
    payload.issues.push({
      code: "unrecognized_keys",
      keys: unrecognized,
      input,
      inst
    });
  }
  if (!proms.length)
    return payload;
  return Promise.all(proms).then(() => {
    return payload;
  });
}
var $ZodObject = /* @__PURE__ */ $constructor("$ZodObject", (inst, def) => {
  $ZodType.init(inst, def);
  const desc = Object.getOwnPropertyDescriptor(def, "shape");
  if (!desc?.get) {
    const sh = def.shape;
    Object.defineProperty(def, "shape", {
      get: () => {
        const newSh = { ...sh };
        Object.defineProperty(def, "shape", {
          value: newSh
        });
        return newSh;
      }
    });
  }
  const _normalized = cached(() => normalizeDef(def));
  defineLazy(inst._zod, "propValues", () => {
    const shape = def.shape;
    const propValues = {};
    for (const key in shape) {
      const field = shape[key]._zod;
      if (field.values) {
        propValues[key] ?? (propValues[key] = new Set);
        for (const v of field.values)
          propValues[key].add(v);
      }
    }
    return propValues;
  });
  const isObject2 = isObject;
  const catchall = def.catchall;
  let value;
  inst._zod.parse = (payload, ctx) => {
    value ?? (value = _normalized.value);
    const input = payload.value;
    if (!isObject2(input)) {
      payload.issues.push({
        expected: "object",
        code: "invalid_type",
        input,
        inst
      });
      return payload;
    }
    payload.value = {};
    const proms = [];
    const shape = value.shape;
    for (const key of value.keys) {
      const el = shape[key];
      const isOptionalIn = el._zod.optin === "optional";
      const isOptionalOut = el._zod.optout === "optional";
      const r = el._zod.run({ value: input[key], issues: [] }, ctx);
      if (r instanceof Promise) {
        proms.push(r.then((r) => handlePropertyResult(r, payload, key, input, isOptionalIn, isOptionalOut)));
      } else {
        handlePropertyResult(r, payload, key, input, isOptionalIn, isOptionalOut);
      }
    }
    if (!catchall) {
      return proms.length ? Promise.all(proms).then(() => payload) : payload;
    }
    return handleCatchall(proms, input, payload, ctx, _normalized.value, inst);
  };
});
var $ZodObjectJIT = /* @__PURE__ */ $constructor("$ZodObjectJIT", (inst, def) => {
  $ZodObject.init(inst, def);
  const superParse = inst._zod.parse;
  const _normalized = cached(() => normalizeDef(def));
  const generateFastpass = (shape) => {
    const doc = new Doc(["shape", "payload", "ctx"]);
    const normalized = _normalized.value;
    const parseStr = (key) => {
      const k = esc(key);
      return `shape[${k}]._zod.run({ value: input[${k}], issues: [] }, ctx)`;
    };
    doc.write(`const input = payload.value;`);
    const ids = Object.create(null);
    let counter = 0;
    for (const key of normalized.keys) {
      ids[key] = `key_${counter++}`;
    }
    doc.write(`const newResult = {};`);
    for (const key of normalized.keys) {
      const id = ids[key];
      const k = esc(key);
      const schema = shape[key];
      const isOptionalIn = schema?._zod?.optin === "optional";
      const isOptionalOut = schema?._zod?.optout === "optional";
      doc.write(`const ${id} = ${parseStr(key)};`);
      if (isOptionalIn && isOptionalOut) {
        doc.write(`
        if (${id}.issues.length) {
          if (${k} in input) {
            payload.issues = payload.issues.concat(${id}.issues.map(iss => ({
              ...iss,
              path: iss.path ? [${k}, ...iss.path] : [${k}]
            })));
          }
        }
        
        if (${id}.value === undefined) {
          if (${k} in input) {
            newResult[${k}] = undefined;
          }
        } else {
          newResult[${k}] = ${id}.value;
        }
        
      `);
      } else if (!isOptionalIn) {
        doc.write(`
        const ${id}_present = ${k} in input;
        if (${id}.issues.length) {
          payload.issues = payload.issues.concat(${id}.issues.map(iss => ({
            ...iss,
            path: iss.path ? [${k}, ...iss.path] : [${k}]
          })));
        }
        if (!${id}_present && !${id}.issues.length) {
          payload.issues.push({
            code: "invalid_type",
            expected: "nonoptional",
            input: undefined,
            path: [${k}]
          });
        }

        if (${id}_present) {
          if (${id}.value === undefined) {
            newResult[${k}] = undefined;
          } else {
            newResult[${k}] = ${id}.value;
          }
        }

      `);
      } else {
        doc.write(`
        if (${id}.issues.length) {
          payload.issues = payload.issues.concat(${id}.issues.map(iss => ({
            ...iss,
            path: iss.path ? [${k}, ...iss.path] : [${k}]
          })));
        }
        
        if (${id}.value === undefined) {
          if (${k} in input) {
            newResult[${k}] = undefined;
          }
        } else {
          newResult[${k}] = ${id}.value;
        }
        
      `);
      }
    }
    doc.write(`payload.value = newResult;`);
    doc.write(`return payload;`);
    const fn = doc.compile();
    return (payload, ctx) => fn(shape, payload, ctx);
  };
  let fastpass;
  const isObject2 = isObject;
  const jit = !globalConfig.jitless;
  const allowsEval2 = allowsEval;
  const fastEnabled = jit && allowsEval2.value;
  const catchall = def.catchall;
  let value;
  inst._zod.parse = (payload, ctx) => {
    value ?? (value = _normalized.value);
    const input = payload.value;
    if (!isObject2(input)) {
      payload.issues.push({
        expected: "object",
        code: "invalid_type",
        input,
        inst
      });
      return payload;
    }
    if (jit && fastEnabled && ctx?.async === false && ctx.jitless !== true) {
      if (!fastpass)
        fastpass = generateFastpass(def.shape);
      payload = fastpass(payload, ctx);
      if (!catchall)
        return payload;
      return handleCatchall([], input, payload, ctx, value, inst);
    }
    return superParse(payload, ctx);
  };
});
function handleUnionResults(results, final, inst, ctx) {
  for (const result of results) {
    if (result.issues.length === 0) {
      final.value = result.value;
      return final;
    }
  }
  const nonaborted = results.filter((r) => !aborted(r));
  if (nonaborted.length === 1) {
    final.value = nonaborted[0].value;
    return nonaborted[0];
  }
  final.issues.push({
    code: "invalid_union",
    input: final.value,
    inst,
    errors: results.map((result) => result.issues.map((iss) => finalizeIssue(iss, ctx, config())))
  });
  return final;
}
var $ZodUnion = /* @__PURE__ */ $constructor("$ZodUnion", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazy(inst._zod, "optin", () => def.options.some((o) => o._zod.optin === "optional") ? "optional" : undefined);
  defineLazy(inst._zod, "optout", () => def.options.some((o) => o._zod.optout === "optional") ? "optional" : undefined);
  defineLazy(inst._zod, "values", () => {
    if (def.options.every((o) => o._zod.values)) {
      return new Set(def.options.flatMap((option) => Array.from(option._zod.values)));
    }
    return;
  });
  defineLazy(inst._zod, "pattern", () => {
    if (def.options.every((o) => o._zod.pattern)) {
      const patterns = def.options.map((o) => o._zod.pattern);
      return new RegExp(`^(${patterns.map((p) => cleanRegex(p.source)).join("|")})$`);
    }
    return;
  });
  const first = def.options.length === 1 ? def.options[0]._zod.run : null;
  inst._zod.parse = (payload, ctx) => {
    if (first) {
      return first(payload, ctx);
    }
    let async = false;
    const results = [];
    for (const option of def.options) {
      const result = option._zod.run({
        value: payload.value,
        issues: []
      }, ctx);
      if (result instanceof Promise) {
        results.push(result);
        async = true;
      } else {
        if (result.issues.length === 0)
          return result;
        results.push(result);
      }
    }
    if (!async)
      return handleUnionResults(results, payload, inst, ctx);
    return Promise.all(results).then((results) => {
      return handleUnionResults(results, payload, inst, ctx);
    });
  };
});
var $ZodIntersection = /* @__PURE__ */ $constructor("$ZodIntersection", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.parse = (payload, ctx) => {
    const input = payload.value;
    const left = def.left._zod.run({ value: input, issues: [] }, ctx);
    const right = def.right._zod.run({ value: input, issues: [] }, ctx);
    const async = left instanceof Promise || right instanceof Promise;
    if (async) {
      return Promise.all([left, right]).then(([left, right]) => {
        return handleIntersectionResults(payload, left, right);
      });
    }
    return handleIntersectionResults(payload, left, right);
  };
});
function mergeValues(a, b) {
  if (a === b) {
    return { valid: true, data: a };
  }
  if (a instanceof Date && b instanceof Date && +a === +b) {
    return { valid: true, data: a };
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const bKeys = Object.keys(b);
    const sharedKeys = Object.keys(a).filter((key) => bKeys.indexOf(key) !== -1);
    const newObj = { ...a, ...b };
    for (const key of sharedKeys) {
      const sharedValue = mergeValues(a[key], b[key]);
      if (!sharedValue.valid) {
        return {
          valid: false,
          mergeErrorPath: [key, ...sharedValue.mergeErrorPath]
        };
      }
      newObj[key] = sharedValue.data;
    }
    return { valid: true, data: newObj };
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) {
      return { valid: false, mergeErrorPath: [] };
    }
    const newArray = [];
    for (let index = 0;index < a.length; index++) {
      const itemA = a[index];
      const itemB = b[index];
      const sharedValue = mergeValues(itemA, itemB);
      if (!sharedValue.valid) {
        return {
          valid: false,
          mergeErrorPath: [index, ...sharedValue.mergeErrorPath]
        };
      }
      newArray.push(sharedValue.data);
    }
    return { valid: true, data: newArray };
  }
  return { valid: false, mergeErrorPath: [] };
}
function handleIntersectionResults(result, left, right) {
  const unrecKeys = new Map;
  let unrecIssue;
  for (const iss of left.issues) {
    if (iss.code === "unrecognized_keys") {
      unrecIssue ?? (unrecIssue = iss);
      for (const k of iss.keys) {
        if (!unrecKeys.has(k))
          unrecKeys.set(k, {});
        unrecKeys.get(k).l = true;
      }
    } else {
      result.issues.push(iss);
    }
  }
  for (const iss of right.issues) {
    if (iss.code === "unrecognized_keys") {
      for (const k of iss.keys) {
        if (!unrecKeys.has(k))
          unrecKeys.set(k, {});
        unrecKeys.get(k).r = true;
      }
    } else {
      result.issues.push(iss);
    }
  }
  const bothKeys = [...unrecKeys].filter(([, f]) => f.l && f.r).map(([k]) => k);
  if (bothKeys.length && unrecIssue) {
    result.issues.push({ ...unrecIssue, keys: bothKeys });
  }
  if (aborted(result))
    return result;
  const merged = mergeValues(left.value, right.value);
  if (!merged.valid) {
    throw new Error(`Unmergable intersection. Error path: ` + `${JSON.stringify(merged.mergeErrorPath)}`);
  }
  result.value = merged.data;
  return result;
}
var $ZodRecord = /* @__PURE__ */ $constructor("$ZodRecord", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.parse = (payload, ctx) => {
    const input = payload.value;
    if (!isPlainObject(input)) {
      payload.issues.push({
        expected: "record",
        code: "invalid_type",
        input,
        inst
      });
      return payload;
    }
    const proms = [];
    const values = def.keyType._zod.values;
    if (values) {
      payload.value = {};
      const recordKeys = new Set;
      for (const key of values) {
        if (typeof key === "string" || typeof key === "number" || typeof key === "symbol") {
          recordKeys.add(typeof key === "number" ? key.toString() : key);
          const keyResult = def.keyType._zod.run({ value: key, issues: [] }, ctx);
          if (keyResult instanceof Promise) {
            throw new Error("Async schemas not supported in object keys currently");
          }
          if (keyResult.issues.length) {
            payload.issues.push({
              code: "invalid_key",
              origin: "record",
              issues: keyResult.issues.map((iss) => finalizeIssue(iss, ctx, config())),
              input: key,
              path: [key],
              inst
            });
            continue;
          }
          const outKey = keyResult.value;
          const result = def.valueType._zod.run({ value: input[key], issues: [] }, ctx);
          if (result instanceof Promise) {
            proms.push(result.then((result) => {
              if (result.issues.length) {
                payload.issues.push(...prefixIssues(key, result.issues));
              }
              payload.value[outKey] = result.value;
            }));
          } else {
            if (result.issues.length) {
              payload.issues.push(...prefixIssues(key, result.issues));
            }
            payload.value[outKey] = result.value;
          }
        }
      }
      let unrecognized;
      for (const key in input) {
        if (!recordKeys.has(key)) {
          unrecognized = unrecognized ?? [];
          unrecognized.push(key);
        }
      }
      if (unrecognized && unrecognized.length > 0) {
        payload.issues.push({
          code: "unrecognized_keys",
          input,
          inst,
          keys: unrecognized
        });
      }
    } else {
      payload.value = {};
      for (const key of Reflect.ownKeys(input)) {
        if (key === "__proto__")
          continue;
        if (!Object.prototype.propertyIsEnumerable.call(input, key))
          continue;
        let keyResult = def.keyType._zod.run({ value: key, issues: [] }, ctx);
        if (keyResult instanceof Promise) {
          throw new Error("Async schemas not supported in object keys currently");
        }
        const checkNumericKey = typeof key === "string" && number.test(key) && keyResult.issues.length;
        if (checkNumericKey) {
          const retryResult = def.keyType._zod.run({ value: Number(key), issues: [] }, ctx);
          if (retryResult instanceof Promise) {
            throw new Error("Async schemas not supported in object keys currently");
          }
          if (retryResult.issues.length === 0) {
            keyResult = retryResult;
          }
        }
        if (keyResult.issues.length) {
          if (def.mode === "loose") {
            payload.value[key] = input[key];
          } else {
            payload.issues.push({
              code: "invalid_key",
              origin: "record",
              issues: keyResult.issues.map((iss) => finalizeIssue(iss, ctx, config())),
              input: key,
              path: [key],
              inst
            });
          }
          continue;
        }
        const result = def.valueType._zod.run({ value: input[key], issues: [] }, ctx);
        if (result instanceof Promise) {
          proms.push(result.then((result) => {
            if (result.issues.length) {
              payload.issues.push(...prefixIssues(key, result.issues));
            }
            payload.value[keyResult.value] = result.value;
          }));
        } else {
          if (result.issues.length) {
            payload.issues.push(...prefixIssues(key, result.issues));
          }
          payload.value[keyResult.value] = result.value;
        }
      }
    }
    if (proms.length) {
      return Promise.all(proms).then(() => payload);
    }
    return payload;
  };
});
var $ZodEnum = /* @__PURE__ */ $constructor("$ZodEnum", (inst, def) => {
  $ZodType.init(inst, def);
  const values = getEnumValues(def.entries);
  const valuesSet = new Set(values);
  inst._zod.values = valuesSet;
  inst._zod.pattern = new RegExp(`^(${values.filter((k) => propertyKeyTypes.has(typeof k)).map((o) => typeof o === "string" ? escapeRegex(o) : o.toString()).join("|")})$`);
  inst._zod.parse = (payload, _ctx) => {
    const input = payload.value;
    if (valuesSet.has(input)) {
      return payload;
    }
    payload.issues.push({
      code: "invalid_value",
      values,
      input,
      inst
    });
    return payload;
  };
});
var $ZodLiteral = /* @__PURE__ */ $constructor("$ZodLiteral", (inst, def) => {
  $ZodType.init(inst, def);
  if (def.values.length === 0) {
    throw new Error("Cannot create literal schema with no valid values");
  }
  const values = new Set(def.values);
  inst._zod.values = values;
  inst._zod.pattern = new RegExp(`^(${def.values.map((o) => typeof o === "string" ? escapeRegex(o) : o ? escapeRegex(o.toString()) : String(o)).join("|")})$`);
  inst._zod.parse = (payload, _ctx) => {
    const input = payload.value;
    if (values.has(input)) {
      return payload;
    }
    payload.issues.push({
      code: "invalid_value",
      values: def.values,
      input,
      inst
    });
    return payload;
  };
});
var $ZodTransform = /* @__PURE__ */ $constructor("$ZodTransform", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.optin = "optional";
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      throw new $ZodEncodeError(inst.constructor.name);
    }
    const _out = def.transform(payload.value, payload);
    if (ctx.async) {
      const output = _out instanceof Promise ? _out : Promise.resolve(_out);
      return output.then((output) => {
        payload.value = output;
        payload.fallback = true;
        return payload;
      });
    }
    if (_out instanceof Promise) {
      throw new $ZodAsyncError;
    }
    payload.value = _out;
    payload.fallback = true;
    return payload;
  };
});
function handleOptionalResult(result, input) {
  if (input === undefined && (result.issues.length || result.fallback)) {
    return { issues: [], value: undefined };
  }
  return result;
}
var $ZodOptional = /* @__PURE__ */ $constructor("$ZodOptional", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.optin = "optional";
  inst._zod.optout = "optional";
  defineLazy(inst._zod, "values", () => {
    return def.innerType._zod.values ? new Set([...def.innerType._zod.values, undefined]) : undefined;
  });
  defineLazy(inst._zod, "pattern", () => {
    const pattern = def.innerType._zod.pattern;
    return pattern ? new RegExp(`^(${cleanRegex(pattern.source)})?$`) : undefined;
  });
  inst._zod.parse = (payload, ctx) => {
    if (def.innerType._zod.optin === "optional") {
      const input = payload.value;
      const result = def.innerType._zod.run(payload, ctx);
      if (result instanceof Promise)
        return result.then((r) => handleOptionalResult(r, input));
      return handleOptionalResult(result, input);
    }
    if (payload.value === undefined) {
      return payload;
    }
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodExactOptional = /* @__PURE__ */ $constructor("$ZodExactOptional", (inst, def) => {
  $ZodOptional.init(inst, def);
  defineLazy(inst._zod, "values", () => def.innerType._zod.values);
  defineLazy(inst._zod, "pattern", () => def.innerType._zod.pattern);
  inst._zod.parse = (payload, ctx) => {
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodNullable = /* @__PURE__ */ $constructor("$ZodNullable", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazy(inst._zod, "optin", () => def.innerType._zod.optin);
  defineLazy(inst._zod, "optout", () => def.innerType._zod.optout);
  defineLazy(inst._zod, "pattern", () => {
    const pattern = def.innerType._zod.pattern;
    return pattern ? new RegExp(`^(${cleanRegex(pattern.source)}|null)$`) : undefined;
  });
  defineLazy(inst._zod, "values", () => {
    return def.innerType._zod.values ? new Set([...def.innerType._zod.values, null]) : undefined;
  });
  inst._zod.parse = (payload, ctx) => {
    if (payload.value === null)
      return payload;
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodDefault = /* @__PURE__ */ $constructor("$ZodDefault", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.optin = "optional";
  defineLazy(inst._zod, "values", () => def.innerType._zod.values);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return def.innerType._zod.run(payload, ctx);
    }
    if (payload.value === undefined) {
      payload.value = def.defaultValue;
      return payload;
    }
    const result = def.innerType._zod.run(payload, ctx);
    if (result instanceof Promise) {
      return result.then((result) => handleDefaultResult(result, def));
    }
    return handleDefaultResult(result, def);
  };
});
function handleDefaultResult(payload, def) {
  if (payload.value === undefined) {
    payload.value = def.defaultValue;
  }
  return payload;
}
var $ZodPrefault = /* @__PURE__ */ $constructor("$ZodPrefault", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.optin = "optional";
  defineLazy(inst._zod, "values", () => def.innerType._zod.values);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return def.innerType._zod.run(payload, ctx);
    }
    if (payload.value === undefined) {
      payload.value = def.defaultValue;
    }
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodNonOptional = /* @__PURE__ */ $constructor("$ZodNonOptional", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazy(inst._zod, "values", () => {
    const v = def.innerType._zod.values;
    return v ? new Set([...v].filter((x) => x !== undefined)) : undefined;
  });
  inst._zod.parse = (payload, ctx) => {
    const result = def.innerType._zod.run(payload, ctx);
    if (result instanceof Promise) {
      return result.then((result) => handleNonOptionalResult(result, inst));
    }
    return handleNonOptionalResult(result, inst);
  };
});
function handleNonOptionalResult(payload, inst) {
  if (!payload.issues.length && payload.value === undefined) {
    payload.issues.push({
      code: "invalid_type",
      expected: "nonoptional",
      input: payload.value,
      inst
    });
  }
  return payload;
}
var $ZodCatch = /* @__PURE__ */ $constructor("$ZodCatch", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.optin = "optional";
  defineLazy(inst._zod, "optout", () => def.innerType._zod.optout);
  defineLazy(inst._zod, "values", () => def.innerType._zod.values);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return def.innerType._zod.run(payload, ctx);
    }
    const result = def.innerType._zod.run(payload, ctx);
    if (result instanceof Promise) {
      return result.then((result) => {
        payload.value = result.value;
        if (result.issues.length) {
          payload.value = def.catchValue({
            ...payload,
            error: {
              issues: result.issues.map((iss) => finalizeIssue(iss, ctx, config()))
            },
            input: payload.value
          });
          payload.issues = [];
          payload.fallback = true;
        }
        return payload;
      });
    }
    payload.value = result.value;
    if (result.issues.length) {
      payload.value = def.catchValue({
        ...payload,
        error: {
          issues: result.issues.map((iss) => finalizeIssue(iss, ctx, config()))
        },
        input: payload.value
      });
      payload.issues = [];
      payload.fallback = true;
    }
    return payload;
  };
});
var $ZodPipe = /* @__PURE__ */ $constructor("$ZodPipe", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazy(inst._zod, "values", () => def.in._zod.values);
  defineLazy(inst._zod, "optin", () => def.in._zod.optin);
  defineLazy(inst._zod, "optout", () => def.out._zod.optout);
  defineLazy(inst._zod, "propValues", () => def.in._zod.propValues);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      const right = def.out._zod.run(payload, ctx);
      if (right instanceof Promise) {
        return right.then((right) => handlePipeResult(right, def.in, ctx));
      }
      return handlePipeResult(right, def.in, ctx);
    }
    const left = def.in._zod.run(payload, ctx);
    if (left instanceof Promise) {
      return left.then((left) => handlePipeResult(left, def.out, ctx));
    }
    return handlePipeResult(left, def.out, ctx);
  };
});
function handlePipeResult(left, next, ctx) {
  if (left.issues.length) {
    left.aborted = true;
    return left;
  }
  return next._zod.run({ value: left.value, issues: left.issues, fallback: left.fallback }, ctx);
}
var $ZodReadonly = /* @__PURE__ */ $constructor("$ZodReadonly", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazy(inst._zod, "propValues", () => def.innerType._zod.propValues);
  defineLazy(inst._zod, "values", () => def.innerType._zod.values);
  defineLazy(inst._zod, "optin", () => def.innerType?._zod?.optin);
  defineLazy(inst._zod, "optout", () => def.innerType?._zod?.optout);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return def.innerType._zod.run(payload, ctx);
    }
    const result = def.innerType._zod.run(payload, ctx);
    if (result instanceof Promise) {
      return result.then(handleReadonlyResult);
    }
    return handleReadonlyResult(result);
  };
});
function handleReadonlyResult(payload) {
  payload.value = Object.freeze(payload.value);
  return payload;
}
var $ZodLazy = /* @__PURE__ */ $constructor("$ZodLazy", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazy(inst._zod, "innerType", () => {
    const d = def;
    if (!d._cachedInner)
      d._cachedInner = def.getter();
    return d._cachedInner;
  });
  defineLazy(inst._zod, "pattern", () => inst._zod.innerType?._zod?.pattern);
  defineLazy(inst._zod, "propValues", () => inst._zod.innerType?._zod?.propValues);
  defineLazy(inst._zod, "optin", () => inst._zod.innerType?._zod?.optin ?? undefined);
  defineLazy(inst._zod, "optout", () => inst._zod.innerType?._zod?.optout ?? undefined);
  inst._zod.parse = (payload, ctx) => {
    const inner = inst._zod.innerType;
    return inner._zod.run(payload, ctx);
  };
});
var $ZodCustom = /* @__PURE__ */ $constructor("$ZodCustom", (inst, def) => {
  $ZodCheck.init(inst, def);
  $ZodType.init(inst, def);
  inst._zod.parse = (payload, _) => {
    return payload;
  };
  inst._zod.check = (payload) => {
    const input = payload.value;
    const r = def.fn(input);
    if (r instanceof Promise) {
      return r.then((r) => handleRefineResult(r, payload, input, inst));
    }
    handleRefineResult(r, payload, input, inst);
    return;
  };
});
function handleRefineResult(result, payload, input, inst) {
  if (!result) {
    const _iss = {
      code: "custom",
      input,
      inst,
      path: [...inst._zod.def.path ?? []],
      continue: !inst._zod.def.abort
    };
    if (inst._zod.def.params)
      _iss.params = inst._zod.def.params;
    payload.issues.push(issue(_iss));
  }
}
// ../node_modules/zod/v4/core/registries.js
var _a2;
var $output = Symbol("ZodOutput");
var $input = Symbol("ZodInput");

class $ZodRegistry {
  constructor() {
    this._map = new WeakMap;
    this._idmap = new Map;
  }
  add(schema, ..._meta) {
    const meta = _meta[0];
    this._map.set(schema, meta);
    if (meta && typeof meta === "object" && "id" in meta) {
      this._idmap.set(meta.id, schema);
    }
    return this;
  }
  clear() {
    this._map = new WeakMap;
    this._idmap = new Map;
    return this;
  }
  remove(schema) {
    const meta = this._map.get(schema);
    if (meta && typeof meta === "object" && "id" in meta) {
      this._idmap.delete(meta.id);
    }
    this._map.delete(schema);
    return this;
  }
  get(schema) {
    const p = schema._zod.parent;
    if (p) {
      const pm = { ...this.get(p) ?? {} };
      delete pm.id;
      const f = { ...pm, ...this._map.get(schema) };
      return Object.keys(f).length ? f : undefined;
    }
    return this._map.get(schema);
  }
  has(schema) {
    return this._map.has(schema);
  }
}
function registry() {
  return new $ZodRegistry;
}
(_a2 = globalThis).__zod_globalRegistry ?? (_a2.__zod_globalRegistry = registry());
var globalRegistry = globalThis.__zod_globalRegistry;
// ../node_modules/zod/v4/core/api.js
function _string(Class, params) {
  return new Class({
    type: "string",
    ...normalizeParams(params)
  });
}
function _email(Class, params) {
  return new Class({
    type: "string",
    format: "email",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _guid(Class, params) {
  return new Class({
    type: "string",
    format: "guid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _uuid(Class, params) {
  return new Class({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _uuidv4(Class, params) {
  return new Class({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: false,
    version: "v4",
    ...normalizeParams(params)
  });
}
function _uuidv6(Class, params) {
  return new Class({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: false,
    version: "v6",
    ...normalizeParams(params)
  });
}
function _uuidv7(Class, params) {
  return new Class({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: false,
    version: "v7",
    ...normalizeParams(params)
  });
}
function _url(Class, params) {
  return new Class({
    type: "string",
    format: "url",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _emoji2(Class, params) {
  return new Class({
    type: "string",
    format: "emoji",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _nanoid(Class, params) {
  return new Class({
    type: "string",
    format: "nanoid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _cuid(Class, params) {
  return new Class({
    type: "string",
    format: "cuid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _cuid2(Class, params) {
  return new Class({
    type: "string",
    format: "cuid2",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _ulid(Class, params) {
  return new Class({
    type: "string",
    format: "ulid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _xid(Class, params) {
  return new Class({
    type: "string",
    format: "xid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _ksuid(Class, params) {
  return new Class({
    type: "string",
    format: "ksuid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _ipv4(Class, params) {
  return new Class({
    type: "string",
    format: "ipv4",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _ipv6(Class, params) {
  return new Class({
    type: "string",
    format: "ipv6",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _cidrv4(Class, params) {
  return new Class({
    type: "string",
    format: "cidrv4",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _cidrv6(Class, params) {
  return new Class({
    type: "string",
    format: "cidrv6",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _base64(Class, params) {
  return new Class({
    type: "string",
    format: "base64",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _base64url(Class, params) {
  return new Class({
    type: "string",
    format: "base64url",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _e164(Class, params) {
  return new Class({
    type: "string",
    format: "e164",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _jwt(Class, params) {
  return new Class({
    type: "string",
    format: "jwt",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _isoDateTime(Class, params) {
  return new Class({
    type: "string",
    format: "datetime",
    check: "string_format",
    offset: false,
    local: false,
    precision: null,
    ...normalizeParams(params)
  });
}
function _isoDate(Class, params) {
  return new Class({
    type: "string",
    format: "date",
    check: "string_format",
    ...normalizeParams(params)
  });
}
function _isoTime(Class, params) {
  return new Class({
    type: "string",
    format: "time",
    check: "string_format",
    precision: null,
    ...normalizeParams(params)
  });
}
function _isoDuration(Class, params) {
  return new Class({
    type: "string",
    format: "duration",
    check: "string_format",
    ...normalizeParams(params)
  });
}
function _number(Class, params) {
  return new Class({
    type: "number",
    checks: [],
    ...normalizeParams(params)
  });
}
function _int(Class, params) {
  return new Class({
    type: "number",
    check: "number_format",
    abort: false,
    format: "safeint",
    ...normalizeParams(params)
  });
}
function _boolean(Class, params) {
  return new Class({
    type: "boolean",
    ...normalizeParams(params)
  });
}
function _null2(Class, params) {
  return new Class({
    type: "null",
    ...normalizeParams(params)
  });
}
function _unknown(Class) {
  return new Class({
    type: "unknown"
  });
}
function _never(Class, params) {
  return new Class({
    type: "never",
    ...normalizeParams(params)
  });
}
function _lt(value, params) {
  return new $ZodCheckLessThan({
    check: "less_than",
    ...normalizeParams(params),
    value,
    inclusive: false
  });
}
function _lte(value, params) {
  return new $ZodCheckLessThan({
    check: "less_than",
    ...normalizeParams(params),
    value,
    inclusive: true
  });
}
function _gt(value, params) {
  return new $ZodCheckGreaterThan({
    check: "greater_than",
    ...normalizeParams(params),
    value,
    inclusive: false
  });
}
function _gte(value, params) {
  return new $ZodCheckGreaterThan({
    check: "greater_than",
    ...normalizeParams(params),
    value,
    inclusive: true
  });
}
function _multipleOf(value, params) {
  return new $ZodCheckMultipleOf({
    check: "multiple_of",
    ...normalizeParams(params),
    value
  });
}
function _maxLength(maximum, params) {
  const ch = new $ZodCheckMaxLength({
    check: "max_length",
    ...normalizeParams(params),
    maximum
  });
  return ch;
}
function _minLength(minimum, params) {
  return new $ZodCheckMinLength({
    check: "min_length",
    ...normalizeParams(params),
    minimum
  });
}
function _length(length, params) {
  return new $ZodCheckLengthEquals({
    check: "length_equals",
    ...normalizeParams(params),
    length
  });
}
function _regex(pattern, params) {
  return new $ZodCheckRegex({
    check: "string_format",
    format: "regex",
    ...normalizeParams(params),
    pattern
  });
}
function _lowercase(params) {
  return new $ZodCheckLowerCase({
    check: "string_format",
    format: "lowercase",
    ...normalizeParams(params)
  });
}
function _uppercase(params) {
  return new $ZodCheckUpperCase({
    check: "string_format",
    format: "uppercase",
    ...normalizeParams(params)
  });
}
function _includes(includes, params) {
  return new $ZodCheckIncludes({
    check: "string_format",
    format: "includes",
    ...normalizeParams(params),
    includes
  });
}
function _startsWith(prefix, params) {
  return new $ZodCheckStartsWith({
    check: "string_format",
    format: "starts_with",
    ...normalizeParams(params),
    prefix
  });
}
function _endsWith(suffix, params) {
  return new $ZodCheckEndsWith({
    check: "string_format",
    format: "ends_with",
    ...normalizeParams(params),
    suffix
  });
}
function _overwrite(tx) {
  return new $ZodCheckOverwrite({
    check: "overwrite",
    tx
  });
}
function _normalize(form) {
  return _overwrite((input) => input.normalize(form));
}
function _trim() {
  return _overwrite((input) => input.trim());
}
function _toLowerCase() {
  return _overwrite((input) => input.toLowerCase());
}
function _toUpperCase() {
  return _overwrite((input) => input.toUpperCase());
}
function _slugify() {
  return _overwrite((input) => slugify(input));
}
function _array(Class, element, params) {
  return new Class({
    type: "array",
    element,
    ...normalizeParams(params)
  });
}
function _refine(Class, fn, _params) {
  const schema = new Class({
    type: "custom",
    check: "custom",
    fn,
    ...normalizeParams(_params)
  });
  return schema;
}
function _superRefine(fn, params) {
  const ch = _check((payload) => {
    payload.addIssue = (issue2) => {
      if (typeof issue2 === "string") {
        payload.issues.push(issue(issue2, payload.value, ch._zod.def));
      } else {
        const _issue = issue2;
        if (_issue.fatal)
          _issue.continue = false;
        _issue.code ?? (_issue.code = "custom");
        _issue.input ?? (_issue.input = payload.value);
        _issue.inst ?? (_issue.inst = ch);
        _issue.continue ?? (_issue.continue = !ch._zod.def.abort);
        payload.issues.push(issue(_issue));
      }
    };
    return fn(payload.value, payload);
  }, params);
  return ch;
}
function _check(fn, params) {
  const ch = new $ZodCheck({
    check: "custom",
    ...normalizeParams(params)
  });
  ch._zod.check = fn;
  return ch;
}
// ../node_modules/zod/v4/core/to-json-schema.js
function initializeContext(params) {
  let target = params?.target ?? "draft-2020-12";
  if (target === "draft-4")
    target = "draft-04";
  if (target === "draft-7")
    target = "draft-07";
  return {
    processors: params.processors ?? {},
    metadataRegistry: params?.metadata ?? globalRegistry,
    target,
    unrepresentable: params?.unrepresentable ?? "throw",
    override: params?.override ?? (() => {}),
    io: params?.io ?? "output",
    counter: 0,
    seen: new Map,
    cycles: params?.cycles ?? "ref",
    reused: params?.reused ?? "inline",
    external: params?.external ?? undefined
  };
}
function process(schema, ctx, _params = { path: [], schemaPath: [] }) {
  var _a;
  const def = schema._zod.def;
  const seen = ctx.seen.get(schema);
  if (seen) {
    seen.count++;
    const isCycle = _params.schemaPath.includes(schema);
    if (isCycle) {
      seen.cycle = _params.path;
    }
    return seen.schema;
  }
  const result = { schema: {}, count: 1, cycle: undefined, path: _params.path };
  ctx.seen.set(schema, result);
  const overrideSchema = schema._zod.toJSONSchema?.();
  if (overrideSchema) {
    result.schema = overrideSchema;
  } else {
    const params = {
      ..._params,
      schemaPath: [..._params.schemaPath, schema],
      path: _params.path
    };
    if (schema._zod.processJSONSchema) {
      schema._zod.processJSONSchema(ctx, result.schema, params);
    } else {
      const _json = result.schema;
      const processor = ctx.processors[def.type];
      if (!processor) {
        throw new Error(`[toJSONSchema]: Non-representable type encountered: ${def.type}`);
      }
      processor(schema, ctx, _json, params);
    }
    const parent = schema._zod.parent;
    if (parent) {
      if (!result.ref)
        result.ref = parent;
      process(parent, ctx, params);
      ctx.seen.get(parent).isParent = true;
    }
  }
  const meta = ctx.metadataRegistry.get(schema);
  if (meta)
    Object.assign(result.schema, meta);
  if (ctx.io === "input" && isTransforming(schema)) {
    delete result.schema.examples;
    delete result.schema.default;
  }
  if (ctx.io === "input" && "_prefault" in result.schema)
    (_a = result.schema).default ?? (_a.default = result.schema._prefault);
  delete result.schema._prefault;
  const _result = ctx.seen.get(schema);
  return _result.schema;
}
function extractDefs(ctx, schema) {
  const root = ctx.seen.get(schema);
  if (!root)
    throw new Error("Unprocessed schema. This is a bug in Zod.");
  const idToSchema = new Map;
  for (const entry of ctx.seen.entries()) {
    const id = ctx.metadataRegistry.get(entry[0])?.id;
    if (id) {
      const existing = idToSchema.get(id);
      if (existing && existing !== entry[0]) {
        throw new Error(`Duplicate schema id "${id}" detected during JSON Schema conversion. Two different schemas cannot share the same id when converted together.`);
      }
      idToSchema.set(id, entry[0]);
    }
  }
  const makeURI = (entry) => {
    const defsSegment = ctx.target === "draft-2020-12" ? "$defs" : "definitions";
    if (ctx.external) {
      const externalId = ctx.external.registry.get(entry[0])?.id;
      const uriGenerator = ctx.external.uri ?? ((id) => id);
      if (externalId) {
        return { ref: uriGenerator(externalId) };
      }
      const id = entry[1].defId ?? entry[1].schema.id ?? `schema${ctx.counter++}`;
      entry[1].defId = id;
      return { defId: id, ref: `${uriGenerator("__shared")}#/${defsSegment}/${id}` };
    }
    if (entry[1] === root) {
      return { ref: "#" };
    }
    const uriPrefix = `#`;
    const defUriPrefix = `${uriPrefix}/${defsSegment}/`;
    const defId = entry[1].schema.id ?? `__schema${ctx.counter++}`;
    return { defId, ref: defUriPrefix + defId };
  };
  const extractToDef = (entry) => {
    if (entry[1].schema.$ref) {
      return;
    }
    const seen = entry[1];
    const { ref, defId } = makeURI(entry);
    seen.def = { ...seen.schema };
    if (defId)
      seen.defId = defId;
    const schema = seen.schema;
    for (const key in schema) {
      delete schema[key];
    }
    schema.$ref = ref;
  };
  if (ctx.cycles === "throw") {
    for (const entry of ctx.seen.entries()) {
      const seen = entry[1];
      if (seen.cycle) {
        throw new Error("Cycle detected: " + `#/${seen.cycle?.join("/")}/<root>` + '\n\nSet the `cycles` parameter to `"ref"` to resolve cyclical schemas with defs.');
      }
    }
  }
  for (const entry of ctx.seen.entries()) {
    const seen = entry[1];
    if (schema === entry[0]) {
      extractToDef(entry);
      continue;
    }
    if (ctx.external) {
      const ext = ctx.external.registry.get(entry[0])?.id;
      if (schema !== entry[0] && ext) {
        extractToDef(entry);
        continue;
      }
    }
    const id = ctx.metadataRegistry.get(entry[0])?.id;
    if (id) {
      extractToDef(entry);
      continue;
    }
    if (seen.cycle) {
      extractToDef(entry);
      continue;
    }
    if (seen.count > 1) {
      if (ctx.reused === "ref") {
        extractToDef(entry);
        continue;
      }
    }
  }
}
function finalize(ctx, schema) {
  const root = ctx.seen.get(schema);
  if (!root)
    throw new Error("Unprocessed schema. This is a bug in Zod.");
  const flattenRef = (zodSchema) => {
    const seen = ctx.seen.get(zodSchema);
    if (seen.ref === null)
      return;
    const schema = seen.def ?? seen.schema;
    const _cached = { ...schema };
    const ref = seen.ref;
    seen.ref = null;
    if (ref) {
      flattenRef(ref);
      const refSeen = ctx.seen.get(ref);
      const refSchema = refSeen.schema;
      if (refSchema.$ref && (ctx.target === "draft-07" || ctx.target === "draft-04" || ctx.target === "openapi-3.0")) {
        schema.allOf = schema.allOf ?? [];
        schema.allOf.push(refSchema);
      } else {
        Object.assign(schema, refSchema);
      }
      Object.assign(schema, _cached);
      const isParentRef = zodSchema._zod.parent === ref;
      if (isParentRef) {
        for (const key in schema) {
          if (key === "$ref" || key === "allOf")
            continue;
          if (!(key in _cached)) {
            delete schema[key];
          }
        }
      }
      if (refSchema.$ref && refSeen.def) {
        for (const key in schema) {
          if (key === "$ref" || key === "allOf")
            continue;
          if (key in refSeen.def && JSON.stringify(schema[key]) === JSON.stringify(refSeen.def[key])) {
            delete schema[key];
          }
        }
      }
    }
    const parent = zodSchema._zod.parent;
    if (parent && parent !== ref) {
      flattenRef(parent);
      const parentSeen = ctx.seen.get(parent);
      if (parentSeen?.schema.$ref) {
        schema.$ref = parentSeen.schema.$ref;
        if (parentSeen.def) {
          for (const key in schema) {
            if (key === "$ref" || key === "allOf")
              continue;
            if (key in parentSeen.def && JSON.stringify(schema[key]) === JSON.stringify(parentSeen.def[key])) {
              delete schema[key];
            }
          }
        }
      }
    }
    ctx.override({
      zodSchema,
      jsonSchema: schema,
      path: seen.path ?? []
    });
  };
  for (const entry of [...ctx.seen.entries()].reverse()) {
    flattenRef(entry[0]);
  }
  const result = {};
  if (ctx.target === "draft-2020-12") {
    result.$schema = "https://json-schema.org/draft/2020-12/schema";
  } else if (ctx.target === "draft-07") {
    result.$schema = "http://json-schema.org/draft-07/schema#";
  } else if (ctx.target === "draft-04") {
    result.$schema = "http://json-schema.org/draft-04/schema#";
  } else if (ctx.target === "openapi-3.0") {}
  if (ctx.external?.uri) {
    const id = ctx.external.registry.get(schema)?.id;
    if (!id)
      throw new Error("Schema is missing an `id` property");
    result.$id = ctx.external.uri(id);
  }
  Object.assign(result, root.def ?? root.schema);
  const rootMetaId = ctx.metadataRegistry.get(schema)?.id;
  if (rootMetaId !== undefined && result.id === rootMetaId)
    delete result.id;
  const defs = ctx.external?.defs ?? {};
  for (const entry of ctx.seen.entries()) {
    const seen = entry[1];
    if (seen.def && seen.defId) {
      if (seen.def.id === seen.defId)
        delete seen.def.id;
      defs[seen.defId] = seen.def;
    }
  }
  if (ctx.external) {} else {
    if (Object.keys(defs).length > 0) {
      if (ctx.target === "draft-2020-12") {
        result.$defs = defs;
      } else {
        result.definitions = defs;
      }
    }
  }
  try {
    const finalized = JSON.parse(JSON.stringify(result));
    Object.defineProperty(finalized, "~standard", {
      value: {
        ...schema["~standard"],
        jsonSchema: {
          input: createStandardJSONSchemaMethod(schema, "input", ctx.processors),
          output: createStandardJSONSchemaMethod(schema, "output", ctx.processors)
        }
      },
      enumerable: false,
      writable: false
    });
    return finalized;
  } catch (_err) {
    throw new Error("Error converting schema to JSON.");
  }
}
function isTransforming(_schema, _ctx) {
  const ctx = _ctx ?? { seen: new Set };
  if (ctx.seen.has(_schema))
    return false;
  ctx.seen.add(_schema);
  const def = _schema._zod.def;
  if (def.type === "transform")
    return true;
  if (def.type === "array")
    return isTransforming(def.element, ctx);
  if (def.type === "set")
    return isTransforming(def.valueType, ctx);
  if (def.type === "lazy")
    return isTransforming(def.getter(), ctx);
  if (def.type === "promise" || def.type === "optional" || def.type === "nonoptional" || def.type === "nullable" || def.type === "readonly" || def.type === "default" || def.type === "prefault") {
    return isTransforming(def.innerType, ctx);
  }
  if (def.type === "intersection") {
    return isTransforming(def.left, ctx) || isTransforming(def.right, ctx);
  }
  if (def.type === "record" || def.type === "map") {
    return isTransforming(def.keyType, ctx) || isTransforming(def.valueType, ctx);
  }
  if (def.type === "pipe") {
    if (_schema._zod.traits.has("$ZodCodec"))
      return true;
    return isTransforming(def.in, ctx) || isTransforming(def.out, ctx);
  }
  if (def.type === "object") {
    for (const key in def.shape) {
      if (isTransforming(def.shape[key], ctx))
        return true;
    }
    return false;
  }
  if (def.type === "union") {
    for (const option of def.options) {
      if (isTransforming(option, ctx))
        return true;
    }
    return false;
  }
  if (def.type === "tuple") {
    for (const item of def.items) {
      if (isTransforming(item, ctx))
        return true;
    }
    if (def.rest && isTransforming(def.rest, ctx))
      return true;
    return false;
  }
  return false;
}
var createToJSONSchemaMethod = (schema, processors = {}) => (params) => {
  const ctx = initializeContext({ ...params, processors });
  process(schema, ctx);
  extractDefs(ctx, schema);
  return finalize(ctx, schema);
};
var createStandardJSONSchemaMethod = (schema, io, processors = {}) => (params) => {
  const { libraryOptions, target } = params ?? {};
  const ctx = initializeContext({ ...libraryOptions ?? {}, target, io, processors });
  process(schema, ctx);
  extractDefs(ctx, schema);
  return finalize(ctx, schema);
};
// ../node_modules/zod/v4/core/json-schema-processors.js
var formatMap = {
  guid: "uuid",
  url: "uri",
  datetime: "date-time",
  json_string: "json-string",
  regex: ""
};
var stringProcessor = (schema, ctx, _json, _params) => {
  const json = _json;
  json.type = "string";
  const { minimum, maximum, format, patterns, contentEncoding } = schema._zod.bag;
  if (typeof minimum === "number")
    json.minLength = minimum;
  if (typeof maximum === "number")
    json.maxLength = maximum;
  if (format) {
    json.format = formatMap[format] ?? format;
    if (json.format === "")
      delete json.format;
    if (format === "time") {
      delete json.format;
    }
  }
  if (contentEncoding)
    json.contentEncoding = contentEncoding;
  if (patterns && patterns.size > 0) {
    const regexes = [...patterns];
    if (regexes.length === 1)
      json.pattern = regexes[0].source;
    else if (regexes.length > 1) {
      json.allOf = [
        ...regexes.map((regex) => ({
          ...ctx.target === "draft-07" || ctx.target === "draft-04" || ctx.target === "openapi-3.0" ? { type: "string" } : {},
          pattern: regex.source
        }))
      ];
    }
  }
};
var numberProcessor = (schema, ctx, _json, _params) => {
  const json = _json;
  const { minimum, maximum, format, multipleOf, exclusiveMaximum, exclusiveMinimum } = schema._zod.bag;
  if (typeof format === "string" && format.includes("int"))
    json.type = "integer";
  else
    json.type = "number";
  const exMin = typeof exclusiveMinimum === "number" && exclusiveMinimum >= (minimum ?? Number.NEGATIVE_INFINITY);
  const exMax = typeof exclusiveMaximum === "number" && exclusiveMaximum <= (maximum ?? Number.POSITIVE_INFINITY);
  const legacy = ctx.target === "draft-04" || ctx.target === "openapi-3.0";
  if (exMin) {
    if (legacy) {
      json.minimum = exclusiveMinimum;
      json.exclusiveMinimum = true;
    } else {
      json.exclusiveMinimum = exclusiveMinimum;
    }
  } else if (typeof minimum === "number") {
    json.minimum = minimum;
  }
  if (exMax) {
    if (legacy) {
      json.maximum = exclusiveMaximum;
      json.exclusiveMaximum = true;
    } else {
      json.exclusiveMaximum = exclusiveMaximum;
    }
  } else if (typeof maximum === "number") {
    json.maximum = maximum;
  }
  if (typeof multipleOf === "number")
    json.multipleOf = multipleOf;
};
var booleanProcessor = (_schema, _ctx, json, _params) => {
  json.type = "boolean";
};
var nullProcessor = (_schema, ctx, json, _params) => {
  if (ctx.target === "openapi-3.0") {
    json.type = "string";
    json.nullable = true;
    json.enum = [null];
  } else {
    json.type = "null";
  }
};
var neverProcessor = (_schema, _ctx, json, _params) => {
  json.not = {};
};
var unknownProcessor = (_schema, _ctx, _json, _params) => {};
var enumProcessor = (schema, _ctx, json, _params) => {
  const def = schema._zod.def;
  const values = getEnumValues(def.entries);
  if (values.every((v) => typeof v === "number"))
    json.type = "number";
  if (values.every((v) => typeof v === "string"))
    json.type = "string";
  json.enum = values;
};
var literalProcessor = (schema, ctx, json, _params) => {
  const def = schema._zod.def;
  const vals = [];
  for (const val of def.values) {
    if (val === undefined) {
      if (ctx.unrepresentable === "throw") {
        throw new Error("Literal `undefined` cannot be represented in JSON Schema");
      }
    } else if (typeof val === "bigint") {
      if (ctx.unrepresentable === "throw") {
        throw new Error("BigInt literals cannot be represented in JSON Schema");
      } else {
        vals.push(Number(val));
      }
    } else {
      vals.push(val);
    }
  }
  if (vals.length === 0) {} else if (vals.length === 1) {
    const val = vals[0];
    json.type = val === null ? "null" : typeof val;
    if (ctx.target === "draft-04" || ctx.target === "openapi-3.0") {
      json.enum = [val];
    } else {
      json.const = val;
    }
  } else {
    if (vals.every((v) => typeof v === "number"))
      json.type = "number";
    if (vals.every((v) => typeof v === "string"))
      json.type = "string";
    if (vals.every((v) => typeof v === "boolean"))
      json.type = "boolean";
    if (vals.every((v) => v === null))
      json.type = "null";
    json.enum = vals;
  }
};
var customProcessor = (_schema, ctx, _json, _params) => {
  if (ctx.unrepresentable === "throw") {
    throw new Error("Custom types cannot be represented in JSON Schema");
  }
};
var transformProcessor = (_schema, ctx, _json, _params) => {
  if (ctx.unrepresentable === "throw") {
    throw new Error("Transforms cannot be represented in JSON Schema");
  }
};
var arrayProcessor = (schema, ctx, _json, params) => {
  const json = _json;
  const def = schema._zod.def;
  const { minimum, maximum } = schema._zod.bag;
  if (typeof minimum === "number")
    json.minItems = minimum;
  if (typeof maximum === "number")
    json.maxItems = maximum;
  json.type = "array";
  json.items = process(def.element, ctx, {
    ...params,
    path: [...params.path, "items"]
  });
};
var objectProcessor = (schema, ctx, _json, params) => {
  const json = _json;
  const def = schema._zod.def;
  json.type = "object";
  json.properties = {};
  const shape = def.shape;
  for (const key in shape) {
    json.properties[key] = process(shape[key], ctx, {
      ...params,
      path: [...params.path, "properties", key]
    });
  }
  const allKeys = new Set(Object.keys(shape));
  const requiredKeys = new Set([...allKeys].filter((key) => {
    const v = def.shape[key]._zod;
    if (ctx.io === "input") {
      return v.optin === undefined;
    } else {
      return v.optout === undefined;
    }
  }));
  if (requiredKeys.size > 0) {
    json.required = Array.from(requiredKeys);
  }
  if (def.catchall?._zod.def.type === "never") {
    json.additionalProperties = false;
  } else if (!def.catchall) {
    if (ctx.io === "output")
      json.additionalProperties = false;
  } else if (def.catchall) {
    json.additionalProperties = process(def.catchall, ctx, {
      ...params,
      path: [...params.path, "additionalProperties"]
    });
  }
};
var unionProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  const isExclusive = def.inclusive === false;
  const options = def.options.map((x, i) => process(x, ctx, {
    ...params,
    path: [...params.path, isExclusive ? "oneOf" : "anyOf", i]
  }));
  if (isExclusive) {
    json.oneOf = options;
  } else {
    json.anyOf = options;
  }
};
var intersectionProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  const a = process(def.left, ctx, {
    ...params,
    path: [...params.path, "allOf", 0]
  });
  const b = process(def.right, ctx, {
    ...params,
    path: [...params.path, "allOf", 1]
  });
  const isSimpleIntersection = (val) => ("allOf" in val) && Object.keys(val).length === 1;
  const allOf = [
    ...isSimpleIntersection(a) ? a.allOf : [a],
    ...isSimpleIntersection(b) ? b.allOf : [b]
  ];
  json.allOf = allOf;
};
var recordProcessor = (schema, ctx, _json, params) => {
  const json = _json;
  const def = schema._zod.def;
  json.type = "object";
  const keyType = def.keyType;
  const keyBag = keyType._zod.bag;
  const patterns = keyBag?.patterns;
  if (def.mode === "loose" && patterns && patterns.size > 0) {
    const valueSchema = process(def.valueType, ctx, {
      ...params,
      path: [...params.path, "patternProperties", "*"]
    });
    json.patternProperties = {};
    for (const pattern of patterns) {
      json.patternProperties[pattern.source] = valueSchema;
    }
  } else {
    if (ctx.target === "draft-07" || ctx.target === "draft-2020-12") {
      json.propertyNames = process(def.keyType, ctx, {
        ...params,
        path: [...params.path, "propertyNames"]
      });
    }
    json.additionalProperties = process(def.valueType, ctx, {
      ...params,
      path: [...params.path, "additionalProperties"]
    });
  }
  const keyValues = keyType._zod.values;
  if (keyValues) {
    const validKeyValues = [...keyValues].filter((v) => typeof v === "string" || typeof v === "number");
    if (validKeyValues.length > 0) {
      json.required = validKeyValues;
    }
  }
};
var nullableProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  const inner = process(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  if (ctx.target === "openapi-3.0") {
    seen.ref = def.innerType;
    json.nullable = true;
  } else {
    json.anyOf = [inner, { type: "null" }];
  }
};
var nonoptionalProcessor = (schema, ctx, _json, params) => {
  const def = schema._zod.def;
  process(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
};
var defaultProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  process(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
  json.default = JSON.parse(JSON.stringify(def.defaultValue));
};
var prefaultProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  process(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
  if (ctx.io === "input")
    json._prefault = JSON.parse(JSON.stringify(def.defaultValue));
};
var catchProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  process(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
  let catchValue;
  try {
    catchValue = def.catchValue(undefined);
  } catch {
    throw new Error("Dynamic catch values are not supported in JSON Schema");
  }
  json.default = catchValue;
};
var pipeProcessor = (schema, ctx, _json, params) => {
  const def = schema._zod.def;
  const inIsTransform = def.in._zod.traits.has("$ZodTransform");
  const innerType = ctx.io === "input" ? inIsTransform ? def.out : def.in : def.out;
  process(innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = innerType;
};
var readonlyProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  process(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
  json.readOnly = true;
};
var optionalProcessor = (schema, ctx, _json, params) => {
  const def = schema._zod.def;
  process(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
};
var lazyProcessor = (schema, ctx, _json, params) => {
  const innerType = schema._zod.innerType;
  process(innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = innerType;
};
// ../node_modules/zod/v4/classic/iso.js
var ZodISODateTime = /* @__PURE__ */ $constructor("ZodISODateTime", (inst, def) => {
  $ZodISODateTime.init(inst, def);
  ZodStringFormat.init(inst, def);
});
function datetime2(params) {
  return _isoDateTime(ZodISODateTime, params);
}
var ZodISODate = /* @__PURE__ */ $constructor("ZodISODate", (inst, def) => {
  $ZodISODate.init(inst, def);
  ZodStringFormat.init(inst, def);
});
function date2(params) {
  return _isoDate(ZodISODate, params);
}
var ZodISOTime = /* @__PURE__ */ $constructor("ZodISOTime", (inst, def) => {
  $ZodISOTime.init(inst, def);
  ZodStringFormat.init(inst, def);
});
function time2(params) {
  return _isoTime(ZodISOTime, params);
}
var ZodISODuration = /* @__PURE__ */ $constructor("ZodISODuration", (inst, def) => {
  $ZodISODuration.init(inst, def);
  ZodStringFormat.init(inst, def);
});
function duration2(params) {
  return _isoDuration(ZodISODuration, params);
}

// ../node_modules/zod/v4/classic/errors.js
var initializer2 = (inst, issues) => {
  $ZodError.init(inst, issues);
  inst.name = "ZodError";
  Object.defineProperties(inst, {
    format: {
      value: (mapper) => formatError(inst, mapper)
    },
    flatten: {
      value: (mapper) => flattenError(inst, mapper)
    },
    addIssue: {
      value: (issue) => {
        inst.issues.push(issue);
        inst.message = JSON.stringify(inst.issues, jsonStringifyReplacer, 2);
      }
    },
    addIssues: {
      value: (issues) => {
        inst.issues.push(...issues);
        inst.message = JSON.stringify(inst.issues, jsonStringifyReplacer, 2);
      }
    },
    isEmpty: {
      get() {
        return inst.issues.length === 0;
      }
    }
  });
};
var ZodRealError = /* @__PURE__ */ $constructor("ZodError", initializer2, {
  Parent: Error
});

// ../node_modules/zod/v4/classic/parse.js
var parse3 = /* @__PURE__ */ _parse(ZodRealError);
var parseAsync2 = /* @__PURE__ */ _parseAsync(ZodRealError);
var safeParse2 = /* @__PURE__ */ _safeParse(ZodRealError);
var safeParseAsync2 = /* @__PURE__ */ _safeParseAsync(ZodRealError);
var encode = /* @__PURE__ */ _encode(ZodRealError);
var decode = /* @__PURE__ */ _decode(ZodRealError);
var encodeAsync = /* @__PURE__ */ _encodeAsync(ZodRealError);
var decodeAsync = /* @__PURE__ */ _decodeAsync(ZodRealError);
var safeEncode = /* @__PURE__ */ _safeEncode(ZodRealError);
var safeDecode = /* @__PURE__ */ _safeDecode(ZodRealError);
var safeEncodeAsync = /* @__PURE__ */ _safeEncodeAsync(ZodRealError);
var safeDecodeAsync = /* @__PURE__ */ _safeDecodeAsync(ZodRealError);

// ../node_modules/zod/v4/classic/schemas.js
var _installedGroups = /* @__PURE__ */ new WeakMap;
function _installLazyMethods(inst, group, methods) {
  const proto = Object.getPrototypeOf(inst);
  let installed = _installedGroups.get(proto);
  if (!installed) {
    installed = new Set;
    _installedGroups.set(proto, installed);
  }
  if (installed.has(group))
    return;
  installed.add(group);
  for (const key in methods) {
    const fn = methods[key];
    Object.defineProperty(proto, key, {
      configurable: true,
      enumerable: false,
      get() {
        const bound = fn.bind(this);
        Object.defineProperty(this, key, {
          configurable: true,
          writable: true,
          enumerable: true,
          value: bound
        });
        return bound;
      },
      set(v) {
        Object.defineProperty(this, key, {
          configurable: true,
          writable: true,
          enumerable: true,
          value: v
        });
      }
    });
  }
}
var ZodType = /* @__PURE__ */ $constructor("ZodType", (inst, def) => {
  $ZodType.init(inst, def);
  Object.assign(inst["~standard"], {
    jsonSchema: {
      input: createStandardJSONSchemaMethod(inst, "input"),
      output: createStandardJSONSchemaMethod(inst, "output")
    }
  });
  inst.toJSONSchema = createToJSONSchemaMethod(inst, {});
  inst.def = def;
  inst.type = def.type;
  Object.defineProperty(inst, "_def", { value: def });
  inst.parse = (data, params) => parse3(inst, data, params, { callee: inst.parse });
  inst.safeParse = (data, params) => safeParse2(inst, data, params);
  inst.parseAsync = async (data, params) => parseAsync2(inst, data, params, { callee: inst.parseAsync });
  inst.safeParseAsync = async (data, params) => safeParseAsync2(inst, data, params);
  inst.spa = inst.safeParseAsync;
  inst.encode = (data, params) => encode(inst, data, params);
  inst.decode = (data, params) => decode(inst, data, params);
  inst.encodeAsync = async (data, params) => encodeAsync(inst, data, params);
  inst.decodeAsync = async (data, params) => decodeAsync(inst, data, params);
  inst.safeEncode = (data, params) => safeEncode(inst, data, params);
  inst.safeDecode = (data, params) => safeDecode(inst, data, params);
  inst.safeEncodeAsync = async (data, params) => safeEncodeAsync(inst, data, params);
  inst.safeDecodeAsync = async (data, params) => safeDecodeAsync(inst, data, params);
  _installLazyMethods(inst, "ZodType", {
    check(...chks) {
      const def = this.def;
      return this.clone(mergeDefs(def, {
        checks: [
          ...def.checks ?? [],
          ...chks.map((ch) => typeof ch === "function" ? { _zod: { check: ch, def: { check: "custom" }, onattach: [] } } : ch)
        ]
      }), { parent: true });
    },
    with(...chks) {
      return this.check(...chks);
    },
    clone(def, params) {
      return clone(this, def, params);
    },
    brand() {
      return this;
    },
    register(reg, meta) {
      reg.add(this, meta);
      return this;
    },
    refine(check, params) {
      return this.check(refine(check, params));
    },
    superRefine(refinement, params) {
      return this.check(superRefine(refinement, params));
    },
    overwrite(fn) {
      return this.check(_overwrite(fn));
    },
    optional() {
      return optional(this);
    },
    exactOptional() {
      return exactOptional(this);
    },
    nullable() {
      return nullable(this);
    },
    nullish() {
      return optional(nullable(this));
    },
    nonoptional(params) {
      return nonoptional(this, params);
    },
    array() {
      return array(this);
    },
    or(arg) {
      return union([this, arg]);
    },
    and(arg) {
      return intersection(this, arg);
    },
    transform(tx) {
      return pipe(this, transform(tx));
    },
    default(d) {
      return _default(this, d);
    },
    prefault(d) {
      return prefault(this, d);
    },
    catch(params) {
      return _catch(this, params);
    },
    pipe(target) {
      return pipe(this, target);
    },
    readonly() {
      return readonly(this);
    },
    describe(description) {
      const cl = this.clone();
      globalRegistry.add(cl, { description });
      return cl;
    },
    meta(...args) {
      if (args.length === 0)
        return globalRegistry.get(this);
      const cl = this.clone();
      globalRegistry.add(cl, args[0]);
      return cl;
    },
    isOptional() {
      return this.safeParse(undefined).success;
    },
    isNullable() {
      return this.safeParse(null).success;
    },
    apply(fn) {
      return fn(this);
    }
  });
  Object.defineProperty(inst, "description", {
    get() {
      return globalRegistry.get(inst)?.description;
    },
    configurable: true
  });
  return inst;
});
var _ZodString = /* @__PURE__ */ $constructor("_ZodString", (inst, def) => {
  $ZodString.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => stringProcessor(inst, ctx, json, params);
  const bag = inst._zod.bag;
  inst.format = bag.format ?? null;
  inst.minLength = bag.minimum ?? null;
  inst.maxLength = bag.maximum ?? null;
  _installLazyMethods(inst, "_ZodString", {
    regex(...args) {
      return this.check(_regex(...args));
    },
    includes(...args) {
      return this.check(_includes(...args));
    },
    startsWith(...args) {
      return this.check(_startsWith(...args));
    },
    endsWith(...args) {
      return this.check(_endsWith(...args));
    },
    min(...args) {
      return this.check(_minLength(...args));
    },
    max(...args) {
      return this.check(_maxLength(...args));
    },
    length(...args) {
      return this.check(_length(...args));
    },
    nonempty(...args) {
      return this.check(_minLength(1, ...args));
    },
    lowercase(params) {
      return this.check(_lowercase(params));
    },
    uppercase(params) {
      return this.check(_uppercase(params));
    },
    trim() {
      return this.check(_trim());
    },
    normalize(...args) {
      return this.check(_normalize(...args));
    },
    toLowerCase() {
      return this.check(_toLowerCase());
    },
    toUpperCase() {
      return this.check(_toUpperCase());
    },
    slugify() {
      return this.check(_slugify());
    }
  });
});
var ZodString = /* @__PURE__ */ $constructor("ZodString", (inst, def) => {
  $ZodString.init(inst, def);
  _ZodString.init(inst, def);
  inst.email = (params) => inst.check(_email(ZodEmail, params));
  inst.url = (params) => inst.check(_url(ZodURL, params));
  inst.jwt = (params) => inst.check(_jwt(ZodJWT, params));
  inst.emoji = (params) => inst.check(_emoji2(ZodEmoji, params));
  inst.guid = (params) => inst.check(_guid(ZodGUID, params));
  inst.uuid = (params) => inst.check(_uuid(ZodUUID, params));
  inst.uuidv4 = (params) => inst.check(_uuidv4(ZodUUID, params));
  inst.uuidv6 = (params) => inst.check(_uuidv6(ZodUUID, params));
  inst.uuidv7 = (params) => inst.check(_uuidv7(ZodUUID, params));
  inst.nanoid = (params) => inst.check(_nanoid(ZodNanoID, params));
  inst.guid = (params) => inst.check(_guid(ZodGUID, params));
  inst.cuid = (params) => inst.check(_cuid(ZodCUID, params));
  inst.cuid2 = (params) => inst.check(_cuid2(ZodCUID2, params));
  inst.ulid = (params) => inst.check(_ulid(ZodULID, params));
  inst.base64 = (params) => inst.check(_base64(ZodBase64, params));
  inst.base64url = (params) => inst.check(_base64url(ZodBase64URL, params));
  inst.xid = (params) => inst.check(_xid(ZodXID, params));
  inst.ksuid = (params) => inst.check(_ksuid(ZodKSUID, params));
  inst.ipv4 = (params) => inst.check(_ipv4(ZodIPv4, params));
  inst.ipv6 = (params) => inst.check(_ipv6(ZodIPv6, params));
  inst.cidrv4 = (params) => inst.check(_cidrv4(ZodCIDRv4, params));
  inst.cidrv6 = (params) => inst.check(_cidrv6(ZodCIDRv6, params));
  inst.e164 = (params) => inst.check(_e164(ZodE164, params));
  inst.datetime = (params) => inst.check(datetime2(params));
  inst.date = (params) => inst.check(date2(params));
  inst.time = (params) => inst.check(time2(params));
  inst.duration = (params) => inst.check(duration2(params));
});
function string2(params) {
  return _string(ZodString, params);
}
var ZodStringFormat = /* @__PURE__ */ $constructor("ZodStringFormat", (inst, def) => {
  $ZodStringFormat.init(inst, def);
  _ZodString.init(inst, def);
});
var ZodEmail = /* @__PURE__ */ $constructor("ZodEmail", (inst, def) => {
  $ZodEmail.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodGUID = /* @__PURE__ */ $constructor("ZodGUID", (inst, def) => {
  $ZodGUID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodUUID = /* @__PURE__ */ $constructor("ZodUUID", (inst, def) => {
  $ZodUUID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodURL = /* @__PURE__ */ $constructor("ZodURL", (inst, def) => {
  $ZodURL.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodEmoji = /* @__PURE__ */ $constructor("ZodEmoji", (inst, def) => {
  $ZodEmoji.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodNanoID = /* @__PURE__ */ $constructor("ZodNanoID", (inst, def) => {
  $ZodNanoID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodCUID = /* @__PURE__ */ $constructor("ZodCUID", (inst, def) => {
  $ZodCUID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodCUID2 = /* @__PURE__ */ $constructor("ZodCUID2", (inst, def) => {
  $ZodCUID2.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodULID = /* @__PURE__ */ $constructor("ZodULID", (inst, def) => {
  $ZodULID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodXID = /* @__PURE__ */ $constructor("ZodXID", (inst, def) => {
  $ZodXID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodKSUID = /* @__PURE__ */ $constructor("ZodKSUID", (inst, def) => {
  $ZodKSUID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodIPv4 = /* @__PURE__ */ $constructor("ZodIPv4", (inst, def) => {
  $ZodIPv4.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodIPv6 = /* @__PURE__ */ $constructor("ZodIPv6", (inst, def) => {
  $ZodIPv6.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodCIDRv4 = /* @__PURE__ */ $constructor("ZodCIDRv4", (inst, def) => {
  $ZodCIDRv4.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodCIDRv6 = /* @__PURE__ */ $constructor("ZodCIDRv6", (inst, def) => {
  $ZodCIDRv6.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodBase64 = /* @__PURE__ */ $constructor("ZodBase64", (inst, def) => {
  $ZodBase64.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodBase64URL = /* @__PURE__ */ $constructor("ZodBase64URL", (inst, def) => {
  $ZodBase64URL.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodE164 = /* @__PURE__ */ $constructor("ZodE164", (inst, def) => {
  $ZodE164.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodJWT = /* @__PURE__ */ $constructor("ZodJWT", (inst, def) => {
  $ZodJWT.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodNumber = /* @__PURE__ */ $constructor("ZodNumber", (inst, def) => {
  $ZodNumber.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => numberProcessor(inst, ctx, json, params);
  _installLazyMethods(inst, "ZodNumber", {
    gt(value, params) {
      return this.check(_gt(value, params));
    },
    gte(value, params) {
      return this.check(_gte(value, params));
    },
    min(value, params) {
      return this.check(_gte(value, params));
    },
    lt(value, params) {
      return this.check(_lt(value, params));
    },
    lte(value, params) {
      return this.check(_lte(value, params));
    },
    max(value, params) {
      return this.check(_lte(value, params));
    },
    int(params) {
      return this.check(int(params));
    },
    safe(params) {
      return this.check(int(params));
    },
    positive(params) {
      return this.check(_gt(0, params));
    },
    nonnegative(params) {
      return this.check(_gte(0, params));
    },
    negative(params) {
      return this.check(_lt(0, params));
    },
    nonpositive(params) {
      return this.check(_lte(0, params));
    },
    multipleOf(value, params) {
      return this.check(_multipleOf(value, params));
    },
    step(value, params) {
      return this.check(_multipleOf(value, params));
    },
    finite() {
      return this;
    }
  });
  const bag = inst._zod.bag;
  inst.minValue = Math.max(bag.minimum ?? Number.NEGATIVE_INFINITY, bag.exclusiveMinimum ?? Number.NEGATIVE_INFINITY) ?? null;
  inst.maxValue = Math.min(bag.maximum ?? Number.POSITIVE_INFINITY, bag.exclusiveMaximum ?? Number.POSITIVE_INFINITY) ?? null;
  inst.isInt = (bag.format ?? "").includes("int") || Number.isSafeInteger(bag.multipleOf ?? 0.5);
  inst.isFinite = true;
  inst.format = bag.format ?? null;
});
function number2(params) {
  return _number(ZodNumber, params);
}
var ZodNumberFormat = /* @__PURE__ */ $constructor("ZodNumberFormat", (inst, def) => {
  $ZodNumberFormat.init(inst, def);
  ZodNumber.init(inst, def);
});
function int(params) {
  return _int(ZodNumberFormat, params);
}
var ZodBoolean = /* @__PURE__ */ $constructor("ZodBoolean", (inst, def) => {
  $ZodBoolean.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => booleanProcessor(inst, ctx, json, params);
});
function boolean2(params) {
  return _boolean(ZodBoolean, params);
}
var ZodNull = /* @__PURE__ */ $constructor("ZodNull", (inst, def) => {
  $ZodNull.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => nullProcessor(inst, ctx, json, params);
});
function _null3(params) {
  return _null2(ZodNull, params);
}
var ZodUnknown = /* @__PURE__ */ $constructor("ZodUnknown", (inst, def) => {
  $ZodUnknown.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => unknownProcessor(inst, ctx, json, params);
});
function unknown() {
  return _unknown(ZodUnknown);
}
var ZodNever = /* @__PURE__ */ $constructor("ZodNever", (inst, def) => {
  $ZodNever.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => neverProcessor(inst, ctx, json, params);
});
function never(params) {
  return _never(ZodNever, params);
}
var ZodArray = /* @__PURE__ */ $constructor("ZodArray", (inst, def) => {
  $ZodArray.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => arrayProcessor(inst, ctx, json, params);
  inst.element = def.element;
  _installLazyMethods(inst, "ZodArray", {
    min(n, params) {
      return this.check(_minLength(n, params));
    },
    nonempty(params) {
      return this.check(_minLength(1, params));
    },
    max(n, params) {
      return this.check(_maxLength(n, params));
    },
    length(n, params) {
      return this.check(_length(n, params));
    },
    unwrap() {
      return this.element;
    }
  });
});
function array(element, params) {
  return _array(ZodArray, element, params);
}
var ZodObject = /* @__PURE__ */ $constructor("ZodObject", (inst, def) => {
  $ZodObjectJIT.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => objectProcessor(inst, ctx, json, params);
  defineLazy(inst, "shape", () => {
    return def.shape;
  });
  _installLazyMethods(inst, "ZodObject", {
    keyof() {
      return _enum(Object.keys(this._zod.def.shape));
    },
    catchall(catchall) {
      return this.clone({ ...this._zod.def, catchall });
    },
    passthrough() {
      return this.clone({ ...this._zod.def, catchall: unknown() });
    },
    loose() {
      return this.clone({ ...this._zod.def, catchall: unknown() });
    },
    strict() {
      return this.clone({ ...this._zod.def, catchall: never() });
    },
    strip() {
      return this.clone({ ...this._zod.def, catchall: undefined });
    },
    extend(incoming) {
      return extend(this, incoming);
    },
    safeExtend(incoming) {
      return safeExtend(this, incoming);
    },
    merge(other) {
      return merge(this, other);
    },
    pick(mask) {
      return pick(this, mask);
    },
    omit(mask) {
      return omit(this, mask);
    },
    partial(...args) {
      return partial(ZodOptional, this, args[0]);
    },
    required(...args) {
      return required(ZodNonOptional, this, args[0]);
    }
  });
});
function object(shape, params) {
  const def = {
    type: "object",
    shape: shape ?? {},
    ...normalizeParams(params)
  };
  return new ZodObject(def);
}
function strictObject(shape, params) {
  return new ZodObject({
    type: "object",
    shape,
    catchall: never(),
    ...normalizeParams(params)
  });
}
var ZodUnion = /* @__PURE__ */ $constructor("ZodUnion", (inst, def) => {
  $ZodUnion.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => unionProcessor(inst, ctx, json, params);
  inst.options = def.options;
});
function union(options, params) {
  return new ZodUnion({
    type: "union",
    options,
    ...normalizeParams(params)
  });
}
var ZodIntersection = /* @__PURE__ */ $constructor("ZodIntersection", (inst, def) => {
  $ZodIntersection.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => intersectionProcessor(inst, ctx, json, params);
});
function intersection(left, right) {
  return new ZodIntersection({
    type: "intersection",
    left,
    right
  });
}
var ZodRecord = /* @__PURE__ */ $constructor("ZodRecord", (inst, def) => {
  $ZodRecord.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => recordProcessor(inst, ctx, json, params);
  inst.keyType = def.keyType;
  inst.valueType = def.valueType;
});
function record(keyType, valueType, params) {
  if (!valueType || !valueType._zod) {
    return new ZodRecord({
      type: "record",
      keyType: string2(),
      valueType: keyType,
      ...normalizeParams(valueType)
    });
  }
  return new ZodRecord({
    type: "record",
    keyType,
    valueType,
    ...normalizeParams(params)
  });
}
var ZodEnum = /* @__PURE__ */ $constructor("ZodEnum", (inst, def) => {
  $ZodEnum.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => enumProcessor(inst, ctx, json, params);
  inst.enum = def.entries;
  inst.options = Object.values(def.entries);
  const keys = new Set(Object.keys(def.entries));
  inst.extract = (values, params) => {
    const newEntries = {};
    for (const value of values) {
      if (keys.has(value)) {
        newEntries[value] = def.entries[value];
      } else
        throw new Error(`Key ${value} not found in enum`);
    }
    return new ZodEnum({
      ...def,
      checks: [],
      ...normalizeParams(params),
      entries: newEntries
    });
  };
  inst.exclude = (values, params) => {
    const newEntries = { ...def.entries };
    for (const value of values) {
      if (keys.has(value)) {
        delete newEntries[value];
      } else
        throw new Error(`Key ${value} not found in enum`);
    }
    return new ZodEnum({
      ...def,
      checks: [],
      ...normalizeParams(params),
      entries: newEntries
    });
  };
});
function _enum(values, params) {
  const entries = Array.isArray(values) ? Object.fromEntries(values.map((v) => [v, v])) : values;
  return new ZodEnum({
    type: "enum",
    entries,
    ...normalizeParams(params)
  });
}
var ZodLiteral = /* @__PURE__ */ $constructor("ZodLiteral", (inst, def) => {
  $ZodLiteral.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => literalProcessor(inst, ctx, json, params);
  inst.values = new Set(def.values);
  Object.defineProperty(inst, "value", {
    get() {
      if (def.values.length > 1) {
        throw new Error("This schema contains multiple valid literal values. Use `.values` instead.");
      }
      return def.values[0];
    }
  });
});
function literal(value, params) {
  return new ZodLiteral({
    type: "literal",
    values: Array.isArray(value) ? value : [value],
    ...normalizeParams(params)
  });
}
var ZodTransform = /* @__PURE__ */ $constructor("ZodTransform", (inst, def) => {
  $ZodTransform.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => transformProcessor(inst, ctx, json, params);
  inst._zod.parse = (payload, _ctx) => {
    if (_ctx.direction === "backward") {
      throw new $ZodEncodeError(inst.constructor.name);
    }
    payload.addIssue = (issue2) => {
      if (typeof issue2 === "string") {
        payload.issues.push(issue(issue2, payload.value, def));
      } else {
        const _issue = issue2;
        if (_issue.fatal)
          _issue.continue = false;
        _issue.code ?? (_issue.code = "custom");
        _issue.input ?? (_issue.input = payload.value);
        _issue.inst ?? (_issue.inst = inst);
        payload.issues.push(issue(_issue));
      }
    };
    const output = def.transform(payload.value, payload);
    if (output instanceof Promise) {
      return output.then((output) => {
        payload.value = output;
        payload.fallback = true;
        return payload;
      });
    }
    payload.value = output;
    payload.fallback = true;
    return payload;
  };
});
function transform(fn) {
  return new ZodTransform({
    type: "transform",
    transform: fn
  });
}
var ZodOptional = /* @__PURE__ */ $constructor("ZodOptional", (inst, def) => {
  $ZodOptional.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => optionalProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function optional(innerType) {
  return new ZodOptional({
    type: "optional",
    innerType
  });
}
var ZodExactOptional = /* @__PURE__ */ $constructor("ZodExactOptional", (inst, def) => {
  $ZodExactOptional.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => optionalProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function exactOptional(innerType) {
  return new ZodExactOptional({
    type: "optional",
    innerType
  });
}
var ZodNullable = /* @__PURE__ */ $constructor("ZodNullable", (inst, def) => {
  $ZodNullable.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => nullableProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function nullable(innerType) {
  return new ZodNullable({
    type: "nullable",
    innerType
  });
}
var ZodDefault = /* @__PURE__ */ $constructor("ZodDefault", (inst, def) => {
  $ZodDefault.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => defaultProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
  inst.removeDefault = inst.unwrap;
});
function _default(innerType, defaultValue) {
  return new ZodDefault({
    type: "default",
    innerType,
    get defaultValue() {
      return typeof defaultValue === "function" ? defaultValue() : shallowClone(defaultValue);
    }
  });
}
var ZodPrefault = /* @__PURE__ */ $constructor("ZodPrefault", (inst, def) => {
  $ZodPrefault.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => prefaultProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function prefault(innerType, defaultValue) {
  return new ZodPrefault({
    type: "prefault",
    innerType,
    get defaultValue() {
      return typeof defaultValue === "function" ? defaultValue() : shallowClone(defaultValue);
    }
  });
}
var ZodNonOptional = /* @__PURE__ */ $constructor("ZodNonOptional", (inst, def) => {
  $ZodNonOptional.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => nonoptionalProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function nonoptional(innerType, params) {
  return new ZodNonOptional({
    type: "nonoptional",
    innerType,
    ...normalizeParams(params)
  });
}
var ZodCatch = /* @__PURE__ */ $constructor("ZodCatch", (inst, def) => {
  $ZodCatch.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => catchProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
  inst.removeCatch = inst.unwrap;
});
function _catch(innerType, catchValue) {
  return new ZodCatch({
    type: "catch",
    innerType,
    catchValue: typeof catchValue === "function" ? catchValue : () => catchValue
  });
}
var ZodPipe = /* @__PURE__ */ $constructor("ZodPipe", (inst, def) => {
  $ZodPipe.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => pipeProcessor(inst, ctx, json, params);
  inst.in = def.in;
  inst.out = def.out;
});
function pipe(in_, out) {
  return new ZodPipe({
    type: "pipe",
    in: in_,
    out
  });
}
var ZodReadonly = /* @__PURE__ */ $constructor("ZodReadonly", (inst, def) => {
  $ZodReadonly.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => readonlyProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function readonly(innerType) {
  return new ZodReadonly({
    type: "readonly",
    innerType
  });
}
var ZodLazy = /* @__PURE__ */ $constructor("ZodLazy", (inst, def) => {
  $ZodLazy.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => lazyProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.getter();
});
function lazy(getter) {
  return new ZodLazy({
    type: "lazy",
    getter
  });
}
var ZodCustom = /* @__PURE__ */ $constructor("ZodCustom", (inst, def) => {
  $ZodCustom.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => customProcessor(inst, ctx, json, params);
});
function refine(fn, _params = {}) {
  return _refine(ZodCustom, fn, _params);
}
function superRefine(fn, params) {
  return _superRefine(fn, params);
}
function json(params) {
  const jsonSchema = lazy(() => {
    return union([string2(params), number2(), boolean2(), _null3(), array(jsonSchema), record(string2(), jsonSchema)]);
  });
  return jsonSchema;
}
// ../node_modules/@hatch/space-sdk/dist/server-contract.js
var PRIVILEGED_CONTRACT_BRAND = "@hatch/space-sdk/privileged-contract/v1";
function definePrivilegedContracts(specs) {
  const contracts = {};
  for (const [name, spec] of Object.entries(specs)) {
    contracts[name] = {
      __brand: PRIVILEGED_CONTRACT_BRAND,
      name,
      request: spec.request,
      response: spec.response,
      ...spec.capabilities !== undefined ? { capabilities: spec.capabilities } : {},
      ...spec.timeoutMs !== undefined ? { timeoutMs: spec.timeoutMs } : {}
    };
  }
  return contracts;
}
var ACTION_BRAND = "@hatch/space-sdk/action/v1";
var LEGACY_ACTION_BRAND = Symbol.for("@hatch/space-sdk/action");
function createDefineAction() {
  return function defineAction(spec) {
    return {
      __brand: ACTION_BRAND,
      request: spec.request,
      response: spec.response,
      ...spec.description !== undefined ? { description: spec.description } : {},
      ...spec.privileged !== undefined ? { privileged: spec.privileged } : {},
      handler: spec.handler
    };
  };
}
// ../node_modules/drizzle-orm/entity.js
var entityKind = Symbol.for("drizzle:entityKind");
var hasOwnEntityKind = Symbol.for("drizzle:hasOwnEntityKind");
function is(value, type) {
  if (!value || typeof value !== "object") {
    return false;
  }
  if (value instanceof type) {
    return true;
  }
  if (!Object.prototype.hasOwnProperty.call(type, entityKind)) {
    throw new Error(`Class "${type.name ?? "<unknown>"}" doesn't look like a Drizzle entity. If this is incorrect and the class is provided by Drizzle, please report this as a bug.`);
  }
  let cls = Object.getPrototypeOf(value).constructor;
  if (cls) {
    while (cls) {
      if (entityKind in cls && cls[entityKind] === type[entityKind]) {
        return true;
      }
      cls = Object.getPrototypeOf(cls);
    }
  }
  return false;
}

// ../node_modules/drizzle-orm/column.js
class Column {
  constructor(table, config) {
    this.table = table;
    this.config = config;
    this.name = config.name;
    this.keyAsName = config.keyAsName;
    this.notNull = config.notNull;
    this.default = config.default;
    this.defaultFn = config.defaultFn;
    this.onUpdateFn = config.onUpdateFn;
    this.hasDefault = config.hasDefault;
    this.primary = config.primaryKey;
    this.isUnique = config.isUnique;
    this.uniqueName = config.uniqueName;
    this.uniqueType = config.uniqueType;
    this.dataType = config.dataType;
    this.columnType = config.columnType;
    this.generated = config.generated;
    this.generatedIdentity = config.generatedIdentity;
  }
  static [entityKind] = "Column";
  name;
  keyAsName;
  primary;
  notNull;
  default;
  defaultFn;
  onUpdateFn;
  hasDefault;
  isUnique;
  uniqueName;
  uniqueType;
  dataType;
  columnType;
  enumValues = undefined;
  generated = undefined;
  generatedIdentity = undefined;
  config;
  mapFromDriverValue(value) {
    return value;
  }
  mapToDriverValue(value) {
    return value;
  }
  shouldDisableInsert() {
    return this.config.generated !== undefined && this.config.generated.type !== "byDefault";
  }
}

// ../node_modules/drizzle-orm/column-builder.js
class ColumnBuilder {
  static [entityKind] = "ColumnBuilder";
  config;
  constructor(name, dataType, columnType) {
    this.config = {
      name,
      keyAsName: name === "",
      notNull: false,
      default: undefined,
      hasDefault: false,
      primaryKey: false,
      isUnique: false,
      uniqueName: undefined,
      uniqueType: undefined,
      dataType,
      columnType,
      generated: undefined
    };
  }
  $type() {
    return this;
  }
  notNull() {
    this.config.notNull = true;
    return this;
  }
  default(value) {
    this.config.default = value;
    this.config.hasDefault = true;
    return this;
  }
  $defaultFn(fn) {
    this.config.defaultFn = fn;
    this.config.hasDefault = true;
    return this;
  }
  $default = this.$defaultFn;
  $onUpdateFn(fn) {
    this.config.onUpdateFn = fn;
    this.config.hasDefault = true;
    return this;
  }
  $onUpdate = this.$onUpdateFn;
  primaryKey() {
    this.config.primaryKey = true;
    this.config.notNull = true;
    return this;
  }
  setName(name) {
    if (this.config.name !== "")
      return;
    this.config.name = name;
  }
}

// ../node_modules/drizzle-orm/table.utils.js
var TableName = Symbol.for("drizzle:Name");

// ../node_modules/drizzle-orm/tracing-utils.js
function iife(fn, ...args) {
  return fn(...args);
}

// ../node_modules/drizzle-orm/pg-core/columns/enum.js
var isPgEnumSym = Symbol.for("drizzle:isPgEnum");
function isPgEnum(obj) {
  return !!obj && typeof obj === "function" && isPgEnumSym in obj && obj[isPgEnumSym] === true;
}

// ../node_modules/drizzle-orm/subquery.js
class Subquery {
  static [entityKind] = "Subquery";
  constructor(sql, fields, alias, isWith = false, usedTables = []) {
    this._ = {
      brand: "Subquery",
      sql,
      selectedFields: fields,
      alias,
      isWith,
      usedTables
    };
  }
}

// ../node_modules/drizzle-orm/version.js
var version2 = "0.45.2";

// ../node_modules/drizzle-orm/tracing.js
var otel;
var rawTracer;
var tracer = {
  startActiveSpan(name, fn) {
    if (!otel) {
      return fn();
    }
    if (!rawTracer) {
      rawTracer = otel.trace.getTracer("drizzle-orm", version2);
    }
    return iife((otel2, rawTracer2) => rawTracer2.startActiveSpan(name, (span) => {
      try {
        return fn(span);
      } catch (e) {
        span.setStatus({
          code: otel2.SpanStatusCode.ERROR,
          message: e instanceof Error ? e.message : "Unknown error"
        });
        throw e;
      } finally {
        span.end();
      }
    }), otel, rawTracer);
  }
};

// ../node_modules/drizzle-orm/view-common.js
var ViewBaseConfig = Symbol.for("drizzle:ViewBaseConfig");

// ../node_modules/drizzle-orm/table.js
var Schema = Symbol.for("drizzle:Schema");
var Columns = Symbol.for("drizzle:Columns");
var ExtraConfigColumns = Symbol.for("drizzle:ExtraConfigColumns");
var OriginalName = Symbol.for("drizzle:OriginalName");
var BaseName = Symbol.for("drizzle:BaseName");
var IsAlias = Symbol.for("drizzle:IsAlias");
var ExtraConfigBuilder = Symbol.for("drizzle:ExtraConfigBuilder");
var IsDrizzleTable = Symbol.for("drizzle:IsDrizzleTable");

class Table {
  static [entityKind] = "Table";
  static Symbol = {
    Name: TableName,
    Schema,
    OriginalName,
    Columns,
    ExtraConfigColumns,
    BaseName,
    IsAlias,
    ExtraConfigBuilder
  };
  [TableName];
  [OriginalName];
  [Schema];
  [Columns];
  [ExtraConfigColumns];
  [BaseName];
  [IsAlias] = false;
  [IsDrizzleTable] = true;
  [ExtraConfigBuilder] = undefined;
  constructor(name, schema, baseName) {
    this[TableName] = this[OriginalName] = name;
    this[Schema] = schema;
    this[BaseName] = baseName;
  }
}

// ../node_modules/drizzle-orm/sql/sql.js
function isSQLWrapper(value) {
  return value !== null && value !== undefined && typeof value.getSQL === "function";
}
function mergeQueries(queries) {
  const result = { sql: "", params: [] };
  for (const query of queries) {
    result.sql += query.sql;
    result.params.push(...query.params);
    if (query.typings?.length) {
      if (!result.typings) {
        result.typings = [];
      }
      result.typings.push(...query.typings);
    }
  }
  return result;
}

class StringChunk {
  static [entityKind] = "StringChunk";
  value;
  constructor(value) {
    this.value = Array.isArray(value) ? value : [value];
  }
  getSQL() {
    return new SQL([this]);
  }
}

class SQL {
  constructor(queryChunks) {
    this.queryChunks = queryChunks;
    for (const chunk of queryChunks) {
      if (is(chunk, Table)) {
        const schemaName = chunk[Table.Symbol.Schema];
        this.usedTables.push(schemaName === undefined ? chunk[Table.Symbol.Name] : schemaName + "." + chunk[Table.Symbol.Name]);
      }
    }
  }
  static [entityKind] = "SQL";
  decoder = noopDecoder;
  shouldInlineParams = false;
  usedTables = [];
  append(query) {
    this.queryChunks.push(...query.queryChunks);
    return this;
  }
  toQuery(config) {
    return tracer.startActiveSpan("drizzle.buildSQL", (span) => {
      const query = this.buildQueryFromSourceParams(this.queryChunks, config);
      span?.setAttributes({
        "drizzle.query.text": query.sql,
        "drizzle.query.params": JSON.stringify(query.params)
      });
      return query;
    });
  }
  buildQueryFromSourceParams(chunks, _config) {
    const config = Object.assign({}, _config, {
      inlineParams: _config.inlineParams || this.shouldInlineParams,
      paramStartIndex: _config.paramStartIndex || { value: 0 }
    });
    const {
      casing,
      escapeName,
      escapeParam,
      prepareTyping,
      inlineParams,
      paramStartIndex
    } = config;
    return mergeQueries(chunks.map((chunk) => {
      if (is(chunk, StringChunk)) {
        return { sql: chunk.value.join(""), params: [] };
      }
      if (is(chunk, Name)) {
        return { sql: escapeName(chunk.value), params: [] };
      }
      if (chunk === undefined) {
        return { sql: "", params: [] };
      }
      if (Array.isArray(chunk)) {
        const result = [new StringChunk("(")];
        for (const [i, p] of chunk.entries()) {
          result.push(p);
          if (i < chunk.length - 1) {
            result.push(new StringChunk(", "));
          }
        }
        result.push(new StringChunk(")"));
        return this.buildQueryFromSourceParams(result, config);
      }
      if (is(chunk, SQL)) {
        return this.buildQueryFromSourceParams(chunk.queryChunks, {
          ...config,
          inlineParams: inlineParams || chunk.shouldInlineParams
        });
      }
      if (is(chunk, Table)) {
        const schemaName = chunk[Table.Symbol.Schema];
        const tableName = chunk[Table.Symbol.Name];
        return {
          sql: schemaName === undefined || chunk[IsAlias] ? escapeName(tableName) : escapeName(schemaName) + "." + escapeName(tableName),
          params: []
        };
      }
      if (is(chunk, Column)) {
        const columnName = casing.getColumnCasing(chunk);
        if (_config.invokeSource === "indexes") {
          return { sql: escapeName(columnName), params: [] };
        }
        const schemaName = chunk.table[Table.Symbol.Schema];
        return {
          sql: chunk.table[IsAlias] || schemaName === undefined ? escapeName(chunk.table[Table.Symbol.Name]) + "." + escapeName(columnName) : escapeName(schemaName) + "." + escapeName(chunk.table[Table.Symbol.Name]) + "." + escapeName(columnName),
          params: []
        };
      }
      if (is(chunk, View)) {
        const schemaName = chunk[ViewBaseConfig].schema;
        const viewName = chunk[ViewBaseConfig].name;
        return {
          sql: schemaName === undefined || chunk[ViewBaseConfig].isAlias ? escapeName(viewName) : escapeName(schemaName) + "." + escapeName(viewName),
          params: []
        };
      }
      if (is(chunk, Param)) {
        if (is(chunk.value, Placeholder)) {
          return { sql: escapeParam(paramStartIndex.value++, chunk), params: [chunk], typings: ["none"] };
        }
        const mappedValue = chunk.value === null ? null : chunk.encoder.mapToDriverValue(chunk.value);
        if (is(mappedValue, SQL)) {
          return this.buildQueryFromSourceParams([mappedValue], config);
        }
        if (inlineParams) {
          return { sql: this.mapInlineParam(mappedValue, config), params: [] };
        }
        let typings = ["none"];
        if (prepareTyping) {
          typings = [prepareTyping(chunk.encoder)];
        }
        return { sql: escapeParam(paramStartIndex.value++, mappedValue), params: [mappedValue], typings };
      }
      if (is(chunk, Placeholder)) {
        return { sql: escapeParam(paramStartIndex.value++, chunk), params: [chunk], typings: ["none"] };
      }
      if (is(chunk, SQL.Aliased) && chunk.fieldAlias !== undefined) {
        return { sql: escapeName(chunk.fieldAlias), params: [] };
      }
      if (is(chunk, Subquery)) {
        if (chunk._.isWith) {
          return { sql: escapeName(chunk._.alias), params: [] };
        }
        return this.buildQueryFromSourceParams([
          new StringChunk("("),
          chunk._.sql,
          new StringChunk(") "),
          new Name(chunk._.alias)
        ], config);
      }
      if (isPgEnum(chunk)) {
        if (chunk.schema) {
          return { sql: escapeName(chunk.schema) + "." + escapeName(chunk.enumName), params: [] };
        }
        return { sql: escapeName(chunk.enumName), params: [] };
      }
      if (isSQLWrapper(chunk)) {
        if (chunk.shouldOmitSQLParens?.()) {
          return this.buildQueryFromSourceParams([chunk.getSQL()], config);
        }
        return this.buildQueryFromSourceParams([
          new StringChunk("("),
          chunk.getSQL(),
          new StringChunk(")")
        ], config);
      }
      if (inlineParams) {
        return { sql: this.mapInlineParam(chunk, config), params: [] };
      }
      return { sql: escapeParam(paramStartIndex.value++, chunk), params: [chunk], typings: ["none"] };
    }));
  }
  mapInlineParam(chunk, { escapeString }) {
    if (chunk === null) {
      return "null";
    }
    if (typeof chunk === "number" || typeof chunk === "boolean") {
      return chunk.toString();
    }
    if (typeof chunk === "string") {
      return escapeString(chunk);
    }
    if (typeof chunk === "object") {
      const mappedValueAsString = chunk.toString();
      if (mappedValueAsString === "[object Object]") {
        return escapeString(JSON.stringify(chunk));
      }
      return escapeString(mappedValueAsString);
    }
    throw new Error("Unexpected param value: " + chunk);
  }
  getSQL() {
    return this;
  }
  as(alias) {
    if (alias === undefined) {
      return this;
    }
    return new SQL.Aliased(this, alias);
  }
  mapWith(decoder) {
    this.decoder = typeof decoder === "function" ? { mapFromDriverValue: decoder } : decoder;
    return this;
  }
  inlineParams() {
    this.shouldInlineParams = true;
    return this;
  }
  if(condition) {
    return condition ? this : undefined;
  }
}

class Name {
  constructor(value) {
    this.value = value;
  }
  static [entityKind] = "Name";
  brand;
  getSQL() {
    return new SQL([this]);
  }
}
function isDriverValueEncoder(value) {
  return typeof value === "object" && value !== null && "mapToDriverValue" in value && typeof value.mapToDriverValue === "function";
}
var noopDecoder = {
  mapFromDriverValue: (value) => value
};
var noopEncoder = {
  mapToDriverValue: (value) => value
};
var noopMapper = {
  ...noopDecoder,
  ...noopEncoder
};

class Param {
  constructor(value, encoder = noopEncoder) {
    this.value = value;
    this.encoder = encoder;
  }
  static [entityKind] = "Param";
  brand;
  getSQL() {
    return new SQL([this]);
  }
}
function sql(strings, ...params) {
  const queryChunks = [];
  if (params.length > 0 || strings.length > 0 && strings[0] !== "") {
    queryChunks.push(new StringChunk(strings[0]));
  }
  for (const [paramIndex, param2] of params.entries()) {
    queryChunks.push(param2, new StringChunk(strings[paramIndex + 1]));
  }
  return new SQL(queryChunks);
}
((sql2) => {
  function empty() {
    return new SQL([]);
  }
  sql2.empty = empty;
  function fromList(list) {
    return new SQL(list);
  }
  sql2.fromList = fromList;
  function raw(str) {
    return new SQL([new StringChunk(str)]);
  }
  sql2.raw = raw;
  function join(chunks, separator) {
    const result = [];
    for (const [i, chunk] of chunks.entries()) {
      if (i > 0 && separator !== undefined) {
        result.push(separator);
      }
      result.push(chunk);
    }
    return new SQL(result);
  }
  sql2.join = join;
  function identifier(value) {
    return new Name(value);
  }
  sql2.identifier = identifier;
  function placeholder2(name2) {
    return new Placeholder(name2);
  }
  sql2.placeholder = placeholder2;
  function param2(value, encoder) {
    return new Param(value, encoder);
  }
  sql2.param = param2;
})(sql || (sql = {}));
((SQL2) => {

  class Aliased {
    constructor(sql2, fieldAlias) {
      this.sql = sql2;
      this.fieldAlias = fieldAlias;
    }
    static [entityKind] = "SQL.Aliased";
    isSelectionField = false;
    getSQL() {
      return this.sql;
    }
    clone() {
      return new Aliased(this.sql, this.fieldAlias);
    }
  }
  SQL2.Aliased = Aliased;
})(SQL || (SQL = {}));

class Placeholder {
  constructor(name2) {
    this.name = name2;
  }
  static [entityKind] = "Placeholder";
  getSQL() {
    return new SQL([this]);
  }
}
var IsDrizzleView = Symbol.for("drizzle:IsDrizzleView");

class View {
  static [entityKind] = "View";
  [ViewBaseConfig];
  [IsDrizzleView] = true;
  constructor({ name: name2, schema, selectedFields, query }) {
    this[ViewBaseConfig] = {
      name: name2,
      originalName: name2,
      schema,
      selectedFields,
      query,
      isExisting: !query,
      isAlias: false
    };
  }
  getSQL() {
    return new SQL([this]);
  }
}
Column.prototype.getSQL = function() {
  return new SQL([this]);
};
Table.prototype.getSQL = function() {
  return new SQL([this]);
};
Subquery.prototype.getSQL = function() {
  return new SQL([this]);
};

// ../node_modules/drizzle-orm/utils.js
function getTableColumns(table) {
  return table[Table.Symbol.Columns];
}
function getColumnNameAndConfig(a, b) {
  return {
    name: typeof a === "string" && a.length > 0 ? a : "",
    config: typeof a === "object" ? a : b
  };
}
var textDecoder = typeof TextDecoder === "undefined" ? null : new TextDecoder;

// ../node_modules/drizzle-orm/sql/expressions/conditions.js
function bindIfParam(value, column) {
  if (isDriverValueEncoder(column) && !isSQLWrapper(value) && !is(value, Param) && !is(value, Placeholder) && !is(value, Column) && !is(value, Table) && !is(value, View)) {
    return new Param(value, column);
  }
  return value;
}
var eq = (left, right) => {
  return sql`${left} = ${bindIfParam(right, left)}`;
};
var ne = (left, right) => {
  return sql`${left} <> ${bindIfParam(right, left)}`;
};
function and(...unfilteredConditions) {
  const conditions = unfilteredConditions.filter((c) => c !== undefined);
  if (conditions.length === 0) {
    return;
  }
  if (conditions.length === 1) {
    return new SQL(conditions);
  }
  return new SQL([
    new StringChunk("("),
    sql.join(conditions, new StringChunk(" and ")),
    new StringChunk(")")
  ]);
}
function or(...unfilteredConditions) {
  const conditions = unfilteredConditions.filter((c) => c !== undefined);
  if (conditions.length === 0) {
    return;
  }
  if (conditions.length === 1) {
    return new SQL(conditions);
  }
  return new SQL([
    new StringChunk("("),
    sql.join(conditions, new StringChunk(" or ")),
    new StringChunk(")")
  ]);
}
var gt = (left, right) => {
  return sql`${left} > ${bindIfParam(right, left)}`;
};
var lt = (left, right) => {
  return sql`${left} < ${bindIfParam(right, left)}`;
};
var lte = (left, right) => {
  return sql`${left} <= ${bindIfParam(right, left)}`;
};
function inArray(column, values) {
  if (Array.isArray(values)) {
    if (values.length === 0) {
      return sql`false`;
    }
    return sql`${column} in ${values.map((v) => bindIfParam(v, column))}`;
  }
  return sql`${column} in ${bindIfParam(values, column)}`;
}
function isNull(value) {
  return sql`${value} is null`;
}
function isNotNull(value) {
  return sql`${value} is not null`;
}

// ../node_modules/drizzle-orm/sql/expressions/select.js
function asc(column) {
  return sql`${column} asc`;
}
function desc(column) {
  return sql`${column} desc`;
}

// ../node_modules/drizzle-orm/sql/functions/aggregate.js
function count(expression) {
  return sql`count(${expression || sql.raw("*")})`.mapWith(Number);
}
function max(expression) {
  return sql`max(${expression})`.mapWith(is(expression, Column) ? expression : String);
}
// ../node_modules/@hatch/space-sdk/dist/saved_product_lists.js
var SAVED_PRODUCT_LISTS_OWNER_ONLY_CODE = "saved_product_lists_owner_only";
var SAVED_PRODUCT_LISTS_UNAVAILABLE_BRAND = "@hatch/space-sdk/SavedProductListsUnavailableError/v1";

class SavedProductListsUnavailableError extends Error {
  __brand = SAVED_PRODUCT_LISTS_UNAVAILABLE_BRAND;
  code = SAVED_PRODUCT_LISTS_OWNER_ONLY_CODE;
  constructor(message = "Live saved products are available only to the Space owner", options) {
    super(message, options);
    this.name = "SavedProductListsUnavailableError";
  }
  static is(value) {
    if (value instanceof SavedProductListsUnavailableError)
      return true;
    return typeof value === "object" && value !== null && value.__brand === SAVED_PRODUCT_LISTS_UNAVAILABLE_BRAND;
  }
}
var CHECKED_FIELDS = ["name", "price", "sale_price", "currency"];
function sameSave(a, b) {
  return a.product.citation_id !== undefined && a.product.citation_id === b.product.citation_id && a.product.url === b.product.url && a.savedAt !== null && a.savedAt === b.savedAt;
}
function mergeSavedProductListsCache(previous, next) {
  if (!previous)
    return next;
  return {
    lists: next.lists.map((list) => {
      const earlier = previous.lists.find((candidate) => candidate.list === list.list);
      if (!earlier)
        return list;
      return {
        ...list,
        items: list.items.map((item) => {
          if (item.product.type !== "catalog" || item.price !== "saved" && item.price !== "refreshing") {
            return item;
          }
          const checked = earlier.items.find((candidate) => (candidate.price === "current" || candidate.price === "cached") && sameSave(candidate, item));
          if (!checked)
            return item;
          const product = { ...item.product };
          for (const field of CHECKED_FIELDS) {
            if (checked.product[field] === undefined)
              delete product[field];
            else
              product[field] = checked.product[field];
          }
          return { ...item, product, price: "cached" };
        })
      };
    })
  };
}

// ../node_modules/@hatch/space-sdk/dist/saved_products_action.js
var MAX_LISTS = 20;
var MAX_LIST_NAME_BYTES = 256;
var CACHE_TABLE = "hatch_saved_products";
var IMAGE_KEY = /^saved-products\/[0-9a-f]{64}\.img$/;
var IMAGE_CONTENT_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);
var MAX_COMMIT_ATTEMPTS = 5;
var displayMessage = string2().refine((message) => message.trim().length > 0);
var savedProductsMessagesSchema = object({
  currentPrice: displayMessage,
  lastCheckedPrice: displayMessage,
  savedPrice: displayMessage,
  snapshotNotice: displayMessage,
  unavailableNotice: displayMessage,
  ownerSharedCopyNotice: displayMessage
});
var ENGLISH_MESSAGES = {
  currentPrice: "Current price",
  lastCheckedPrice: "Last checked price",
  savedPrice: "Saved price",
  snapshotNotice: "These are the saved products from the owner's last visit; prices may have changed since.",
  unavailableNotice: "Saved products aren't available in this copy.",
  ownerSharedCopyNotice: "This is your shared copy. Open the original Space in Muse to see live saved products."
};
var SAVED_PRODUCTS_REQUEST_SCHEMA = object({}).strict();
var PRODUCT_SCHEMA = object({
  type: _enum(["catalog", "marketplace", "browser"]),
  url: string2(),
  name: string2(),
  image_url: string2().nullable().optional(),
  citation_id: string2().optional(),
  product_id: string2().optional(),
  provider: string2().optional(),
  retailer_name: string2().optional(),
  brand: string2().optional(),
  price: string2().optional(),
  sale_price: string2().optional(),
  currency: string2().optional()
}).catchall(json());
var SAVED_PRODUCTS_RESPONSE_SCHEMA = object({
  lists: array(object({
    list: string2(),
    missing: boolean2(),
    items: array(object({
      product: PRODUCT_SCHEMA,
      image: string2().nullable(),
      priceLabel: string2().nullable()
    }))
  })),
  snapshotAt: string2().nullable(),
  notice: string2().nullable()
});
function savedProductsActionFor() {
  const defineAction = createDefineAction();
  return function savedProductsAction(options) {
    const configured = options?.messages;
    const messages = configured === "en" ? ENGLISH_MESSAGES : authoredMessages(configured);
    const selection = selectionOf(options);
    return defineAction({
      request: SAVED_PRODUCTS_REQUEST_SCHEMA,
      response: SAVED_PRODUCTS_RESPONSE_SCHEMA,
      description: "Returns the owner's saved product lists for this page: live for the owner, and the owner's last saved copy for anyone else.",
      handler: (ctx) => readSavedProducts(ctx, selection, messages)
    });
  };
}
function authoredMessages(configured) {
  const result = savedProductsMessagesSchema.safeParse(configured);
  if (!result.success) {
    throw new TypeError(`savedProductsAction requires messages: "en" for an English Space or all six display messages in the Space's language`);
  }
  return result.data;
}
function selectionOf(options) {
  if (options.lists === undefined)
    return { key: "declared", lists: [] };
  const lists = [...options.lists];
  if (lists.length === 0 || lists.length > MAX_LISTS) {
    throw new TypeError("savedProductsAction takes 1 to 20 list names");
  }
  const encoder = new TextEncoder;
  for (const name of lists) {
    if (typeof name !== "string" || name.length === 0 || encoder.encode(name).length > MAX_LIST_NAME_BYTES) {
      throw new TypeError("savedProductsAction takes list names of 1 to 256 UTF-8 bytes");
    }
  }
  if (new Set(lists).size !== lists.length) {
    throw new TypeError("savedProductsAction takes unique list names");
  }
  return { key: `lists:${JSON.stringify(lists)}`, lists };
}
async function readSavedProducts(ctx, selection, messages) {
  const startedMs = Date.now();
  let live;
  try {
    live = await ctx.tool.saved_product_lists(selection.lists);
  } catch (error) {
    if (!SavedProductListsUnavailableError.is(error))
      throw error;
    return savedCopy(ctx, selection, messages);
  }
  const lists = await commitLiveRead(ctx, selection, live, startedMs);
  return {
    lists: await publicLists(ctx, lists, { live: true, messages }),
    snapshotAt: null,
    notice: null
  };
}
async function savedCopy(ctx, selection, messages) {
  const ownerCopy = ctx.viewer?.source === "cloudflare" && ctx.viewer.isOwner === true;
  const unavailable = { lists: [], snapshotAt: null, notice: ownerCopy ? messages.ownerSharedCopyNotice : messages.unavailableNotice };
  const declared = ctx.savedProductLists;
  const names = selection.lists.length === 0 ? declared : selection.lists;
  if (declared === undefined || names === undefined || names.some((name) => !declared.includes(name))) {
    return unavailable;
  }
  const db = ctx.db();
  const row = await cacheTableExists(db) ? await readRow(db, selection) : null;
  if (row === null)
    return unavailable;
  const saved = new Map(row.lists.lists.map((list) => [list.list, list]));
  const lists = names.flatMap((name) => saved.get(name) ?? []);
  if (lists.length === 0)
    return unavailable;
  return {
    lists: await publicLists(ctx, { lists }, { live: false, messages }),
    snapshotAt: row.readAt,
    notice: ownerCopy ? messages.ownerSharedCopyNotice : messages.snapshotNotice
  };
}
async function commitLiveRead(ctx, selection, live, startedMs) {
  const db = ctx.db();
  await db.run(sql`CREATE TABLE IF NOT EXISTS hatch_saved_products (
      selection TEXT PRIMARY KEY NOT NULL,
      revision INTEGER NOT NULL,
      started_ms INTEGER NOT NULL,
      read_at TEXT NOT NULL,
      fingerprint TEXT NOT NULL,
      lists TEXT NOT NULL
    )`);
  const readAt = new Date().toISOString();
  const fresh = withoutPhotoUrls(live);
  for (let attempt = 0;attempt < MAX_COMMIT_ATTEMPTS; attempt += 1) {
    const row = await readRow(db, selection);
    if (row !== null && row.startedMs > startedMs)
      return row.lists;
    const merged = mergeSavedProductListsCache(row?.lists, fresh);
    const fingerprint = await fingerprintOf(merged);
    const body = JSON.stringify(merged);
    const committed = row === null ? await db.all(sql`INSERT INTO hatch_saved_products (selection, revision, started_ms, read_at, fingerprint, lists)
              VALUES (${selection.key}, 1, ${startedMs}, ${readAt}, ${fingerprint}, ${body})
              ON CONFLICT(selection) DO NOTHING RETURNING revision`) : await db.all(sql`UPDATE hatch_saved_products
              SET revision = revision + 1, started_ms = ${startedMs}, read_at = ${readAt},
                fingerprint = ${fingerprint}, lists = ${body}
              WHERE selection = ${selection.key} AND revision = ${row.revision} RETURNING revision`);
    if (committed.length === 0)
      continue;
    if (row?.fingerprint !== fingerprint)
      ctx.invalidateQueries();
    return merged;
  }
  throw new Error("the saved products cache kept changing during this read; try again");
}
async function cacheTableExists(db) {
  const rows = await db.all(sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ${CACHE_TABLE}`);
  return rows.length > 0;
}
var STORED_ITEM = object({
  product: PRODUCT_SCHEMA,
  image: _null3(),
  imageKey: string2().regex(IMAGE_KEY).nullable(),
  imageVersion: string2().min(1).nullable(),
  savedAt: string2().nullable(),
  price: _enum(["current", "saved", "refreshing", "cached"])
});
var STORED_LISTS = object({
  lists: array(object({ list: string2(), missing: boolean2(), items: array(STORED_ITEM) }))
});
var STORED_ROW = object({
  revision: number2().int(),
  started_ms: number2().int(),
  read_at: string2(),
  fingerprint: string2(),
  lists: string2()
});
async function readRow(db, selection) {
  const rows = await db.all(sql`SELECT revision, started_ms, read_at, fingerprint, lists FROM hatch_saved_products
      WHERE selection = ${selection.key}`);
  if (rows.length === 0)
    return null;
  const row = STORED_ROW.safeParse(rows[0]);
  let lists;
  try {
    lists = row.success ? JSON.parse(row.data.lists) : undefined;
  } catch {
    lists = undefined;
  }
  const parsed = STORED_LISTS.safeParse(lists);
  if (!row.success || !parsed.success) {
    throw new Error("the saved products cache in this Space's database is unreadable");
  }
  return {
    revision: row.data.revision,
    startedMs: row.data.started_ms,
    readAt: row.data.read_at,
    fingerprint: row.data.fingerprint,
    lists: parsed.data
  };
}
function withoutPhotoUrls(lists) {
  return {
    lists: lists.lists.map((list) => ({
      ...list,
      items: list.items.map((item) => ({ ...item, image: null }))
    }))
  };
}
async function fingerprintOf(lists) {
  const shown = lists.lists.map((list) => ({
    list: list.list,
    missing: list.missing,
    items: list.items.map((item) => {
      const { image_url: _expiring, ...product } = item.product;
      return {
        product,
        imageKey: item.imageKey,
        imageVersion: item.imageVersion,
        savedAt: item.savedAt,
        price: item.price === "current" || item.price === "cached" ? "checked" : "saved"
      };
    })
  }));
  const bytes = new TextEncoder().encode(canonicalJson(shown));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
function canonicalJson(value) {
  if (Array.isArray(value))
    return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value).filter(([, field]) => field !== undefined).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
    return `{${entries.map(([key, field]) => `${JSON.stringify(key)}:${canonicalJson(field)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}
async function publicLists(ctx, lists, { live, messages }) {
  const photos = new Map;
  const photo = (item) => {
    const { imageKey: key, imageVersion: version } = item;
    if (key === null || version === null)
      return Promise.resolve(null);
    const cacheKey = `${key}
${version}`;
    let url = photos.get(cacheKey);
    if (url === undefined) {
      url = live ? versionedUrl(ctx, key, version) : storedPhotoUrl(ctx, key);
      photos.set(cacheKey, url);
    }
    return url;
  };
  return Promise.all(lists.lists.map(async (list) => ({
    list: list.list,
    missing: list.missing,
    items: await Promise.all(list.items.map(async (item) => ({
      product: item.product,
      image: await photo(item),
      priceLabel: priceLabel(item, live, messages)
    })))
  })));
}
async function storedPhotoUrl(ctx, key) {
  const stored = await ctx.blobs.head(key);
  if (stored === null || stored.key !== key || !IMAGE_CONTENT_TYPES.has(stored.contentType) || stored.size <= 0 || stored.etag.length === 0) {
    return null;
  }
  return versionedUrl(ctx, key, stored.etag);
}
async function versionedUrl(ctx, key, version) {
  const url = await ctx.blobs.getUrl(key);
  const hash = url.indexOf("#");
  const [base, fragment] = hash === -1 ? [url, ""] : [url.slice(0, hash), url.slice(hash)];
  return `${base}${base.includes("?") ? "&" : "?"}v=${encodeURIComponent(version)}${fragment}`;
}
function priceLabel(item, live, messages) {
  const { price, sale_price: sale } = item.product;
  if (!price && !sale)
    return null;
  switch (item.price) {
    case "current":
      return live ? messages.currentPrice : messages.lastCheckedPrice;
    case "cached":
      return messages.lastCheckedPrice;
    case "saved":
    case "refreshing":
      return messages.savedPrice;
  }
}

// ../node_modules/@hatch/space-sdk/dist/index.js
var defineAction = createDefineAction();
var savedProductsAction = savedProductsActionFor();

// .generated/privileged.contract.ts
var privileged = definePrivilegedContracts({
  makeImageThumbnail: {
    request: object({
      dataBase64: string2().min(1).max(50000000)
    }),
    response: object({
      thumbnailBase64: string2().nullable()
    }),
    timeoutMs: 30000
  },
  makeStoredImageThumbnail: {
    request: object({
      spaceDir: string2().min(1).max(500),
      blobKey: string2().min(1).max(500)
    }),
    response: object({
      thumbnailBase64: string2().nullable()
    }),
    timeoutMs: 30000
  }
});

// ../node_modules/drizzle-orm/sqlite-core/foreign-keys.js
class ForeignKeyBuilder {
  static [entityKind] = "SQLiteForeignKeyBuilder";
  reference;
  _onUpdate;
  _onDelete;
  constructor(config, actions) {
    this.reference = () => {
      const { name, columns, foreignColumns } = config();
      return { name, columns, foreignTable: foreignColumns[0].table, foreignColumns };
    };
    if (actions) {
      this._onUpdate = actions.onUpdate;
      this._onDelete = actions.onDelete;
    }
  }
  onUpdate(action) {
    this._onUpdate = action;
    return this;
  }
  onDelete(action) {
    this._onDelete = action;
    return this;
  }
  build(table) {
    return new ForeignKey(table, this);
  }
}

class ForeignKey {
  constructor(table, builder) {
    this.table = table;
    this.reference = builder.reference;
    this.onUpdate = builder._onUpdate;
    this.onDelete = builder._onDelete;
  }
  static [entityKind] = "SQLiteForeignKey";
  reference;
  onUpdate;
  onDelete;
  getName() {
    const { name, columns, foreignColumns } = this.reference();
    const columnNames = columns.map((column) => column.name);
    const foreignColumnNames = foreignColumns.map((column) => column.name);
    const chunks = [
      this.table[TableName],
      ...columnNames,
      foreignColumns[0].table[TableName],
      ...foreignColumnNames
    ];
    return name ?? `${chunks.join("_")}_fk`;
  }
}

// ../node_modules/drizzle-orm/sqlite-core/unique-constraint.js
function uniqueKeyName(table, columns) {
  return `${table[TableName]}_${columns.join("_")}_unique`;
}

// ../node_modules/drizzle-orm/sqlite-core/columns/common.js
class SQLiteColumnBuilder extends ColumnBuilder {
  static [entityKind] = "SQLiteColumnBuilder";
  foreignKeyConfigs = [];
  references(ref, actions = {}) {
    this.foreignKeyConfigs.push({ ref, actions });
    return this;
  }
  unique(name) {
    this.config.isUnique = true;
    this.config.uniqueName = name;
    return this;
  }
  generatedAlwaysAs(as, config) {
    this.config.generated = {
      as,
      type: "always",
      mode: config?.mode ?? "virtual"
    };
    return this;
  }
  buildForeignKeys(column, table) {
    return this.foreignKeyConfigs.map(({ ref, actions }) => {
      return ((ref2, actions2) => {
        const builder = new ForeignKeyBuilder(() => {
          const foreignColumn = ref2();
          return { columns: [column], foreignColumns: [foreignColumn] };
        });
        if (actions2.onUpdate) {
          builder.onUpdate(actions2.onUpdate);
        }
        if (actions2.onDelete) {
          builder.onDelete(actions2.onDelete);
        }
        return builder.build(table);
      })(ref, actions);
    });
  }
}

class SQLiteColumn extends Column {
  constructor(table, config) {
    if (!config.uniqueName) {
      config.uniqueName = uniqueKeyName(table, [config.name]);
    }
    super(table, config);
    this.table = table;
  }
  static [entityKind] = "SQLiteColumn";
}

// ../node_modules/drizzle-orm/sqlite-core/columns/blob.js
class SQLiteBigIntBuilder extends SQLiteColumnBuilder {
  static [entityKind] = "SQLiteBigIntBuilder";
  constructor(name) {
    super(name, "bigint", "SQLiteBigInt");
  }
  build(table) {
    return new SQLiteBigInt(table, this.config);
  }
}

class SQLiteBigInt extends SQLiteColumn {
  static [entityKind] = "SQLiteBigInt";
  getSQLType() {
    return "blob";
  }
  mapFromDriverValue(value) {
    if (typeof Buffer !== "undefined" && Buffer.from) {
      const buf = Buffer.isBuffer(value) ? value : value instanceof ArrayBuffer ? Buffer.from(value) : value.buffer ? Buffer.from(value.buffer, value.byteOffset, value.byteLength) : Buffer.from(value);
      return BigInt(buf.toString("utf8"));
    }
    return BigInt(textDecoder.decode(value));
  }
  mapToDriverValue(value) {
    return Buffer.from(value.toString());
  }
}

class SQLiteBlobJsonBuilder extends SQLiteColumnBuilder {
  static [entityKind] = "SQLiteBlobJsonBuilder";
  constructor(name) {
    super(name, "json", "SQLiteBlobJson");
  }
  build(table) {
    return new SQLiteBlobJson(table, this.config);
  }
}

class SQLiteBlobJson extends SQLiteColumn {
  static [entityKind] = "SQLiteBlobJson";
  getSQLType() {
    return "blob";
  }
  mapFromDriverValue(value) {
    if (typeof Buffer !== "undefined" && Buffer.from) {
      const buf = Buffer.isBuffer(value) ? value : value instanceof ArrayBuffer ? Buffer.from(value) : value.buffer ? Buffer.from(value.buffer, value.byteOffset, value.byteLength) : Buffer.from(value);
      return JSON.parse(buf.toString("utf8"));
    }
    return JSON.parse(textDecoder.decode(value));
  }
  mapToDriverValue(value) {
    return Buffer.from(JSON.stringify(value));
  }
}

class SQLiteBlobBufferBuilder extends SQLiteColumnBuilder {
  static [entityKind] = "SQLiteBlobBufferBuilder";
  constructor(name) {
    super(name, "buffer", "SQLiteBlobBuffer");
  }
  build(table) {
    return new SQLiteBlobBuffer(table, this.config);
  }
}

class SQLiteBlobBuffer extends SQLiteColumn {
  static [entityKind] = "SQLiteBlobBuffer";
  mapFromDriverValue(value) {
    if (Buffer.isBuffer(value)) {
      return value;
    }
    return Buffer.from(value);
  }
  getSQLType() {
    return "blob";
  }
}
function blob(a, b) {
  const { name, config } = getColumnNameAndConfig(a, b);
  if (config?.mode === "json") {
    return new SQLiteBlobJsonBuilder(name);
  }
  if (config?.mode === "bigint") {
    return new SQLiteBigIntBuilder(name);
  }
  return new SQLiteBlobBufferBuilder(name);
}

// ../node_modules/drizzle-orm/sqlite-core/columns/custom.js
class SQLiteCustomColumnBuilder extends SQLiteColumnBuilder {
  static [entityKind] = "SQLiteCustomColumnBuilder";
  constructor(name, fieldConfig, customTypeParams) {
    super(name, "custom", "SQLiteCustomColumn");
    this.config.fieldConfig = fieldConfig;
    this.config.customTypeParams = customTypeParams;
  }
  build(table) {
    return new SQLiteCustomColumn(table, this.config);
  }
}

class SQLiteCustomColumn extends SQLiteColumn {
  static [entityKind] = "SQLiteCustomColumn";
  sqlName;
  mapTo;
  mapFrom;
  constructor(table, config) {
    super(table, config);
    this.sqlName = config.customTypeParams.dataType(config.fieldConfig);
    this.mapTo = config.customTypeParams.toDriver;
    this.mapFrom = config.customTypeParams.fromDriver;
  }
  getSQLType() {
    return this.sqlName;
  }
  mapFromDriverValue(value) {
    return typeof this.mapFrom === "function" ? this.mapFrom(value) : value;
  }
  mapToDriverValue(value) {
    return typeof this.mapTo === "function" ? this.mapTo(value) : value;
  }
}
function customType(customTypeParams) {
  return (a, b) => {
    const { name, config } = getColumnNameAndConfig(a, b);
    return new SQLiteCustomColumnBuilder(name, config, customTypeParams);
  };
}

// ../node_modules/drizzle-orm/sqlite-core/columns/integer.js
class SQLiteBaseIntegerBuilder extends SQLiteColumnBuilder {
  static [entityKind] = "SQLiteBaseIntegerBuilder";
  constructor(name, dataType, columnType) {
    super(name, dataType, columnType);
    this.config.autoIncrement = false;
  }
  primaryKey(config) {
    if (config?.autoIncrement) {
      this.config.autoIncrement = true;
    }
    this.config.hasDefault = true;
    return super.primaryKey();
  }
}

class SQLiteBaseInteger extends SQLiteColumn {
  static [entityKind] = "SQLiteBaseInteger";
  autoIncrement = this.config.autoIncrement;
  getSQLType() {
    return "integer";
  }
}

class SQLiteIntegerBuilder extends SQLiteBaseIntegerBuilder {
  static [entityKind] = "SQLiteIntegerBuilder";
  constructor(name) {
    super(name, "number", "SQLiteInteger");
  }
  build(table) {
    return new SQLiteInteger(table, this.config);
  }
}

class SQLiteInteger extends SQLiteBaseInteger {
  static [entityKind] = "SQLiteInteger";
}

class SQLiteTimestampBuilder extends SQLiteBaseIntegerBuilder {
  static [entityKind] = "SQLiteTimestampBuilder";
  constructor(name, mode) {
    super(name, "date", "SQLiteTimestamp");
    this.config.mode = mode;
  }
  defaultNow() {
    return this.default(sql`(cast((julianday('now') - 2440587.5)*86400000 as integer))`);
  }
  build(table) {
    return new SQLiteTimestamp(table, this.config);
  }
}

class SQLiteTimestamp extends SQLiteBaseInteger {
  static [entityKind] = "SQLiteTimestamp";
  mode = this.config.mode;
  mapFromDriverValue(value) {
    if (this.config.mode === "timestamp") {
      return new Date(value * 1000);
    }
    return new Date(value);
  }
  mapToDriverValue(value) {
    const unix = value.getTime();
    if (this.config.mode === "timestamp") {
      return Math.floor(unix / 1000);
    }
    return unix;
  }
}

class SQLiteBooleanBuilder extends SQLiteBaseIntegerBuilder {
  static [entityKind] = "SQLiteBooleanBuilder";
  constructor(name, mode) {
    super(name, "boolean", "SQLiteBoolean");
    this.config.mode = mode;
  }
  build(table) {
    return new SQLiteBoolean(table, this.config);
  }
}

class SQLiteBoolean extends SQLiteBaseInteger {
  static [entityKind] = "SQLiteBoolean";
  mode = this.config.mode;
  mapFromDriverValue(value) {
    return Number(value) === 1;
  }
  mapToDriverValue(value) {
    return value ? 1 : 0;
  }
}
function integer2(a, b) {
  const { name, config } = getColumnNameAndConfig(a, b);
  if (config?.mode === "timestamp" || config?.mode === "timestamp_ms") {
    return new SQLiteTimestampBuilder(name, config.mode);
  }
  if (config?.mode === "boolean") {
    return new SQLiteBooleanBuilder(name, config.mode);
  }
  return new SQLiteIntegerBuilder(name);
}

// ../node_modules/drizzle-orm/sqlite-core/columns/numeric.js
class SQLiteNumericBuilder extends SQLiteColumnBuilder {
  static [entityKind] = "SQLiteNumericBuilder";
  constructor(name) {
    super(name, "string", "SQLiteNumeric");
  }
  build(table) {
    return new SQLiteNumeric(table, this.config);
  }
}

class SQLiteNumeric extends SQLiteColumn {
  static [entityKind] = "SQLiteNumeric";
  mapFromDriverValue(value) {
    if (typeof value === "string")
      return value;
    return String(value);
  }
  getSQLType() {
    return "numeric";
  }
}

class SQLiteNumericNumberBuilder extends SQLiteColumnBuilder {
  static [entityKind] = "SQLiteNumericNumberBuilder";
  constructor(name) {
    super(name, "number", "SQLiteNumericNumber");
  }
  build(table) {
    return new SQLiteNumericNumber(table, this.config);
  }
}

class SQLiteNumericNumber extends SQLiteColumn {
  static [entityKind] = "SQLiteNumericNumber";
  mapFromDriverValue(value) {
    if (typeof value === "number")
      return value;
    return Number(value);
  }
  mapToDriverValue = String;
  getSQLType() {
    return "numeric";
  }
}

class SQLiteNumericBigIntBuilder extends SQLiteColumnBuilder {
  static [entityKind] = "SQLiteNumericBigIntBuilder";
  constructor(name) {
    super(name, "bigint", "SQLiteNumericBigInt");
  }
  build(table) {
    return new SQLiteNumericBigInt(table, this.config);
  }
}

class SQLiteNumericBigInt extends SQLiteColumn {
  static [entityKind] = "SQLiteNumericBigInt";
  mapFromDriverValue = BigInt;
  mapToDriverValue = String;
  getSQLType() {
    return "numeric";
  }
}
function numeric(a, b) {
  const { name, config } = getColumnNameAndConfig(a, b);
  const mode = config?.mode;
  return mode === "number" ? new SQLiteNumericNumberBuilder(name) : mode === "bigint" ? new SQLiteNumericBigIntBuilder(name) : new SQLiteNumericBuilder(name);
}

// ../node_modules/drizzle-orm/sqlite-core/columns/real.js
class SQLiteRealBuilder extends SQLiteColumnBuilder {
  static [entityKind] = "SQLiteRealBuilder";
  constructor(name) {
    super(name, "number", "SQLiteReal");
  }
  build(table) {
    return new SQLiteReal(table, this.config);
  }
}

class SQLiteReal extends SQLiteColumn {
  static [entityKind] = "SQLiteReal";
  getSQLType() {
    return "real";
  }
}
function real(name) {
  return new SQLiteRealBuilder(name ?? "");
}

// ../node_modules/drizzle-orm/sqlite-core/columns/text.js
class SQLiteTextBuilder extends SQLiteColumnBuilder {
  static [entityKind] = "SQLiteTextBuilder";
  constructor(name, config) {
    super(name, "string", "SQLiteText");
    this.config.enumValues = config.enum;
    this.config.length = config.length;
  }
  build(table) {
    return new SQLiteText(table, this.config);
  }
}

class SQLiteText extends SQLiteColumn {
  static [entityKind] = "SQLiteText";
  enumValues = this.config.enumValues;
  length = this.config.length;
  constructor(table, config) {
    super(table, config);
  }
  getSQLType() {
    return `text${this.config.length ? `(${this.config.length})` : ""}`;
  }
}

class SQLiteTextJsonBuilder extends SQLiteColumnBuilder {
  static [entityKind] = "SQLiteTextJsonBuilder";
  constructor(name) {
    super(name, "json", "SQLiteTextJson");
  }
  build(table) {
    return new SQLiteTextJson(table, this.config);
  }
}

class SQLiteTextJson extends SQLiteColumn {
  static [entityKind] = "SQLiteTextJson";
  getSQLType() {
    return "text";
  }
  mapFromDriverValue(value) {
    return JSON.parse(value);
  }
  mapToDriverValue(value) {
    return JSON.stringify(value);
  }
}
function text(a, b = {}) {
  const { name, config } = getColumnNameAndConfig(a, b);
  if (config.mode === "json") {
    return new SQLiteTextJsonBuilder(name);
  }
  return new SQLiteTextBuilder(name, config);
}

// ../node_modules/drizzle-orm/sqlite-core/columns/all.js
function getSQLiteColumnBuilders() {
  return {
    blob,
    customType,
    integer: integer2,
    numeric,
    real,
    text
  };
}

// ../node_modules/drizzle-orm/sqlite-core/table.js
var InlineForeignKeys = Symbol.for("drizzle:SQLiteInlineForeignKeys");

class SQLiteTable extends Table {
  static [entityKind] = "SQLiteTable";
  static Symbol = Object.assign({}, Table.Symbol, {
    InlineForeignKeys
  });
  [Table.Symbol.Columns];
  [InlineForeignKeys] = [];
  [Table.Symbol.ExtraConfigBuilder] = undefined;
}
function sqliteTableBase(name, columns, extraConfig, schema, baseName = name) {
  const rawTable = new SQLiteTable(name, schema, baseName);
  const parsedColumns = typeof columns === "function" ? columns(getSQLiteColumnBuilders()) : columns;
  const builtColumns = Object.fromEntries(Object.entries(parsedColumns).map(([name2, colBuilderBase]) => {
    const colBuilder = colBuilderBase;
    colBuilder.setName(name2);
    const column = colBuilder.build(rawTable);
    rawTable[InlineForeignKeys].push(...colBuilder.buildForeignKeys(column, rawTable));
    return [name2, column];
  }));
  const table = Object.assign(rawTable, builtColumns);
  table[Table.Symbol.Columns] = builtColumns;
  table[Table.Symbol.ExtraConfigColumns] = builtColumns;
  if (extraConfig) {
    table[SQLiteTable.Symbol.ExtraConfigBuilder] = extraConfig;
  }
  return table;
}
var sqliteTable = (name, columns, extraConfig) => {
  return sqliteTableBase(name, columns, extraConfig);
};

// ../node_modules/drizzle-orm/sqlite-core/indexes.js
class IndexBuilderOn {
  constructor(name, unique) {
    this.name = name;
    this.unique = unique;
  }
  static [entityKind] = "SQLiteIndexBuilderOn";
  on(...columns) {
    return new IndexBuilder(this.name, columns, this.unique);
  }
}

class IndexBuilder {
  static [entityKind] = "SQLiteIndexBuilder";
  config;
  constructor(name, columns, unique) {
    this.config = {
      name,
      columns,
      unique,
      where: undefined
    };
  }
  where(condition) {
    this.config.where = condition;
    return this;
  }
  build(table) {
    return new Index(this.config, table);
  }
}

class Index {
  static [entityKind] = "SQLiteIndex";
  config;
  constructor(config, table) {
    this.config = { ...config, table };
  }
}
function uniqueIndex(name) {
  return new IndexBuilderOn(name, true);
}

// src/schema.ts
var members = sqliteTable("members", {
  id: integer2("id").primaryKey({ autoIncrement: true }),
  role: text("role", { enum: ["ceo", "gm", "tool"] }).notNull(),
  name: text("name").notNull(),
  department: text("department").notNull().default(""),
  title: text("title").notNull().default(""),
  capabilities: text("capabilities").notNull().default(""),
  initials: text("initials").notNull().default(""),
  color: text("color").notNull().default("#8e8e93"),
  avatarKey: text("avatar_key"),
  avatarBlobKey: text("avatar_blob_key"),
  coverBlobKey: text("cover_blob_key"),
  profileNote: text("profile_note").notNull().default(""),
  platformKind: text("platform_kind"),
  platformUrl: text("platform_url"),
  accountStats: text("account_stats"),
  accountStatsUpdatedAt: integer2("account_stats_updated_at", { mode: "timestamp_ms" }),
  status: text("status", { enum: ["idle", "working", "offline"] }).notNull().default("idle"),
  credentialStatus: text("credential_status", {
    enum: ["saved", "none"]
  }).notNull().default("none"),
  credentialNote: text("credential_note").notNull().default(""),
  sortOrder: integer2("sort_order").notNull().default(0),
  removedAt: integer2("removed_at", { mode: "timestamp_ms" }),
  createdAt: integer2("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date)
});
var quotas = sqliteTable("quotas", {
  id: integer2("id").primaryKey({ autoIncrement: true }),
  memberId: integer2("member_id").notNull().references(() => members.id),
  label: text("label").notNull(),
  kind: text("kind", { enum: ["window", "credits"] }).notNull(),
  total: real("total"),
  used: real("used"),
  unit: text("unit").notNull().default(""),
  resetNote: text("reset_note").notNull().default(""),
  updatedAt: integer2("updated_at", { mode: "timestamp_ms" }),
  sortOrder: integer2("sort_order").notNull().default(0)
});
var tasks = sqliteTable("tasks", {
  id: integer2("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  detail: text("detail").notNull().default(""),
  assigneeId: integer2("assignee_id").references(() => members.id),
  status: text("status", {
    enum: ["queued", "working", "review", "reviewing", "blocked", "done", "cancelled"]
  }).notNull().default("queued"),
  progress: integer2("progress").notNull().default(0),
  assistantNo: integer2("assistant_no"),
  reviewingSince: integer2("reviewing_since", { mode: "timestamp_ms" }),
  boardOrder: real("board_order"),
  result: text("result").notNull().default(""),
  dispatchContext: text("dispatch_context", { mode: "json" }).$type(),
  cardUpdatedAt: integer2("card_updated_at", { mode: "timestamp_ms" }),
  createdAt: integer2("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date),
  updatedAt: integer2("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date)
});
var messages = sqliteTable("messages", {
  id: integer2("id").primaryKey({ autoIncrement: true }),
  senderId: integer2("sender_id").references(() => members.id),
  kind: text("kind", {
    enum: ["chat", "assignment", "progress", "result", "question", "blocked", "system"]
  }).notNull().default("chat"),
  body: text("body").notNull(),
  assistantNo: integer2("assistant_no"),
  taskId: integer2("task_id").references(() => tasks.id),
  mediaKind: text("media_kind", { enum: ["image", "video", "audio", "file"] }),
  mediaBlobKey: text("media_blob_key"),
  mediaThumbBlobKey: text("media_thumb_blob_key"),
  mediaName: text("media_name").notNull().default(""),
  mediaMime: text("media_mime").notNull().default(""),
  replyToId: integer2("reply_to_id"),
  batchKey: text("batch_key"),
  mentions: text("mentions").notNull().default('{"all":false,"ids":[]}'),
  createdAt: integer2("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date)
});
var typingSignals = sqliteTable("typing_signals", {
  id: integer2("id").primaryKey({ autoIncrement: true }),
  memberId: integer2("member_id").notNull().references(() => members.id),
  messageId: integer2("message_id"),
  assistantNo: integer2("assistant_no"),
  triggerAt: integer2("trigger_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: integer2("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date)
}, (table) => [
  uniqueIndex("typing_signals_member_trigger_unique").on(table.memberId, table.triggerAt)
]);
var stageEvents = sqliteTable("stage_events", {
  id: integer2("id").primaryKey({ autoIncrement: true }),
  messageId: integer2("message_id").notNull(),
  assistantNo: integer2("assistant_no"),
  stage: text("stage").notNull(),
  detail: text("detail").notNull().default(""),
  createdAt: integer2("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date)
});
var escalations = sqliteTable("escalations", {
  id: integer2("id").primaryKey({ autoIncrement: true }),
  taskId: integer2("task_id").references(() => tasks.id),
  messageId: integer2("message_id").notNull(),
  assistantNo: integer2("assistant_no").notNull(),
  detail: text("detail").notNull().default(""),
  status: text("status", { enum: ["pending", "done"] }).notNull().default("pending"),
  createdAt: integer2("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date),
  resolvedAt: integer2("resolved_at", { mode: "timestamp_ms" })
});
var promptArchives = sqliteTable("prompt_archives", {
  id: integer2("id").primaryKey({ autoIncrement: true }),
  kind: text("kind", { enum: ["assistant_input", "member_dispatch"] }).notNull(),
  assistantNo: integer2("assistant_no").notNull(),
  memberId: integer2("member_id").references(() => members.id),
  taskId: integer2("task_id").references(() => tasks.id),
  triggerMessageId: integer2("trigger_message_id"),
  content: text("content").notNull().default(""),
  createdAt: integer2("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date)
});
var settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull().default("")
});

// src/assistantAvatar.ts
var ASSISTANT_AVATAR_MIME = "image/webp";
var ASSISTANT_AVATAR_BASE64 = "UklGRhgXAABXRUJQVlA4IAwXAABQdQCdASoAAQABPpFCnEolo6KiJ5Jq4LASCWMtgG1Kv5E9o3NtHbBL2Q/TRt9vMz5znp7/u+/lb0baR7Y/5ZyV3DzkAY7MoXGuKblqMCWQLfKULTM3wace9Cu0qQfvCQsJahqO62kO+5Y0/ctMus2K4u6LCpQC62zB+9kJv/+STtmYww3zHeaaEX0Vc1I7ZwWD+3Mc9TxFL364eOB9GYIoVVyXy7sXJuFgVA5ohvzJ3XzY7u8RUG2WW4HwRSO83XL226AztI0aHuJy8TRvWnRYh1IgNvrNDM3+EQFEeg84J//BbpYgHeMEiaZ1k126D0IFADcN30aqX4P2hmXl6UPZOZTNAO1PR75K9XmdVU+MFDqOg76uLtKFLdfMgnTY/syX7merynGUAUAkytGKIQ8Awkli+LKxuogPzKS+mhJioORj4AXWcyjn2miUgZWxRRyjDPzsKwaZRuwOQTCfMDzWoePujA8tE5F+GEeT/nFvb6VzI4vBwRh2FLX39zh7WGMdALsCOzDF+rhQsv/wk8bBkPcUXcPaonsJFwYuWsc0QWxvdgTgOjkSg55TBkBjqhRQai19zV5gMxAjNXiAC1FCkFBUdPkyc2LQX7kvLA9szZzyahY4EOBti/73BUmteUEv78kODaRutjTcAkLY6cnIW9z41D/KWKtOFb3NYM+QbGAJ/Fp5WNHFHo3FbXXa6ehjzrAVnoVI9sxavGajpTpQfGdWLBd9+/G4kYNcWsjfx6bVBKBrpMOY9BexbUqq5jl0l9qTp3Fme0uJ/TYgkcNegLfFQGuGnBXucwaIlMu98j+ehEJhdaQP7EhQq9mOf4yrD3jVsXao08vt4/iqKChubhn5rGIby3DkQooHo/2x2xaH2sQ88DQEZS37i369LElXm9dP/rP2N6D+wGUzkPXhuZP8DXk9ADcralOpWyH1w6uACiVkAi0cXkEL6OtHpYmWcnFceNYTdxEhHfVJyOmV6vZR/+B51f8uiIR771Xp/E9vZxZ76PqcjZ4SNQ7o3kU37LD/Y4P7fvq5bHIUkZu9CTOC9qoc3I+ok3bdFZ9FJrklweW6HpAx1kxZU52Pawuon8Qbu3LYShOX1PMXQt0wNLoIBpDhoEw+v17JNIWnTS/BI0Flsq92QRniH9WCoF3fk8XadFNoFjrU/bcA3088g7RQMGwMZXI9OOZRg1LLEmVNNflezrueKWlDHsxcR3NNwtcr+GSCDrvW+odK+BH8k3NMjXZG20nsu2eqAyueRT8gAAD+14Ew4spduXfMZ1hYjYrBGlCKOzJi2Bj6t2gRNXqA+SCNgAeZc5OiUXSmD/bjdrkN3ipPkagRz2Ab1bUvSYeS5dEqXT6H9fQC4AY0Ic9QHe0eIcFFRKkaWQF3IG5LO8UcBgd8g3VAtBcs+/4jEQZNz9qUFg/rYBk2ecDfdjlG2bS9V1F1vANOAZjKrhL4LyKr40OilcJvy/Uyu9y9+p25HcBtNZAIkLYC/+uZMaT48EmRDT0eKuo/m2LO8LNR69qo2fXYyCs2mMPgzWvQNfJLNfuJViKH2GVAjIlZeBLBtOqNz3zVw9foz5hm7gp8TUon/aCZ06vwVNv9m4VMO5uMSW1ar7XJdB4o4wMGzSS4p37BLVH/VXUaRP1aAAAAn0pLrBDTGdVtDtLu1hbdQNdKUQ2C8XufSBsf5a2iqNlP+d0Iq9GNx/Rr6MgZvOV40iJLFZGpOBHRcnazzWQyQhR1oL8Wv8mLXlZVw1zpMHAJUG6cXiGEp9PBh0DOFs7npmgMQVoukPDLlgmvJUB7kJRJZLkejLOtJm67IrBzl+9cSKad5oaj2r9Zt3GySmQYgHsMPM+gC6mRtpZnzU7/M7774V1DkfiQSDC2z5iBqwvfeGWtyq9wD5A/T3ALMZxBP9zyy3vwqM4Bo4QIu1lbcG1jqZlhWTxRdE1ei8OYoZBbzhODkRGQALKJTxiRSr+aACGQWNPC6/J29b0SCBQD3Qxh5xwK7WmLzf5/ryLK0oyyuIWoWOjmq+nc9H+zaRfkZo/0CAtNiTFzyvqPlQ0dbxl31w+7GmgdU/DOqbE0KNasbR2CMZROMPKMTqNbpZo2lQwyaw7ouGxHguKmAZ8+aYTKaYjb44hIyN7XUN2+1bVu3UQI/raFh+PpJJCKe2M73PuP5pAt8PF60ALOmmwriTp1IDimQG/f+/77yVqR0cqBgEiGNgWF2okAAB5LtpvkcBwfV96yI6lfQomw+RYPoUFtHV+uwW/0/AuOqDnOKITl/PAhWK5KKpkVNUDKqkX8Fnn/dV83Vz1+XliWX9MFEEplx4vkElpnbkUxUK6SWovMfKer+r4eLqNoJItbH5Vji1lZYNAIcuBXMdQftimLRXMSo/L1fFnJYNWp68wWjWPVMK6yqc6qRPUIuGxGmX1wItkXNVyH3XS9JL/2jKf6hURV9rjGLKExRxaz0OeANl/BI1e6EQvvsMD5Djpz9k2l1Vvf0WPJR0thqr10fI+F8mQkXgOpM2MWfWcOA5UzLpTZEYMLAu59cNTjGmZzNy7T2wVSZSwCvAWVoRCXYoHD2wAOeg46tHgD5bOymDdlULonfqNYBnlUBZllxQUhHXuVlix3lySPUr+BjavovkVmR39vd/T2TVjMbEjKaP8ygorhuwhD4a3k4zWEb+8odQ79K5W7a58v+9HemwYRjaGhJRuh/Vvor5R2O8+E+GgcL5hurwFvfO2MqB5lGHkqiqzvZ1z3tsR2bU6ENiYcVRo2CmsRgXkhUIm5aCVDC6A5pIlxVG8CU06PBS8rh8LY82v9oP5ezrqji7SKCD5wrpxcPK/XWvGyum21BECnzb2mmER1OfrWFCfj7gsej6zst0PKi8L6hzkSTK8t2CgYuakD2f4SBeCETOAnKDMlgSHg43JcoFVu/8X472XzoU4lACE2XVbsxNCwJG+41NWrOynEzZwyG2YfKjybEjQPwn1c+SsU5FCj76NnJNNwsd1RpH9SsXHMmedPSfdyn35qNecvcE1bRI8Haznhcm9npz0FMifjUT4QCIobokUtmvlvCA1YX32euQb53PZwG05CsRHiOgNOtiGYpNSj/JLOjDglLHC70FcXNHf47KP+132HfZdoVqAXfcTzct8IcZHHq0KnbJly2bMTMOVi+aN/AbkGooIuRy9TzbsD64Aos3jXSADmUvdyDFlXstfYk2h6X8jCi14MbvgIAdL/eyuDLmw4Kva+dUSN8/b85OTGkC/ZDIWGV7PnZc5bTJum1dwJYFuwdPcoqXDiRK45ThKUw8maiEMrn0aE2aLt9EYhJRRUSv7fLIgoT0tKcOffx6bVSPp5PoFFQdIpQleJ8N2r/D6hAF6lfFtLGoccMuhxQKWNN/J4UXzexX08kRkWk1+9RGc7Gm/Lgb9JlYLcA3s3LYP6Xic7vbSml3lvuBJbnGm4/RoF8Ul18nGl/S0rzNzzDB32Bz9MHXRxyfW9Pfbs6dUgyULXjGdavjOIv3eh/taUl/F2D+3A7GB72/aWjULGiz27xWW4VLfTDO2GaKh5u4uxv5O9vX9h1/pgy/IhkLB8Ah3f7mtpaiqrvafoIpn2cfyqtcah7Hp2ZhNgrgg5vO87SH//BCZFyEYS6+rLjDTP0qsjdLGS0RvFOh2hUT0O/Jr9c65qY6AY/qTxaK8L/hG5J4GTsIM/XdFQdwqWEExt+T0XmTQEFR36Cxcb90+SCSnZji0UXmG6mzi7HeRNOpYD3lalTP8CUTZy/tyabJ04bKk9EVtaSOs8UKtv7lt9LbulXXn83nakA2faK7oyXsxAHDJSSzF3/ubqrmVFv0RQG9LTEFMwI9268JbahvmQvD3hbCqob0jQwZAQwwcCFkBRlbHQFKbnyxikTTn66VVsU1wGAEiMvjNjkKQ9cEbTxVfUGIruwJI2Yt9AbSx2EN0jGpNEITMhsaxLA8mA9Smq1tKrJTsnfy2KK+FF4+WfOXlb4JfmcBd1nBe4OXg+sKm2fQJAmPZXswPh3RHK1jEk9QoOO53DTniHP3rjII7sFTDElOEjzBTMYySB4/vK2/Vq3QVQDqIZqsVoUKiGujiJYd6i6CFSvAAxDnSX3tiQn+q20f6mOq0gGHkg++Jxna/DT7FbdcbqBK58SjfqvdeRA1fyfXDUhDpKmt6TwxD3rwTej5madoGDrAu9fcEkl4nkJu89LX3sGih2DO0qwLg5YusA8yBT8Y1P1HKRn8XNUv4nvpbOa7Nupp6v9sbrxux+GAljVz4VJf4ajbyfc2tr6PL+Dx5cAfr9DLnJk7AMADk+5EVSPMwb9cxvKR6tRZfhWtHxXlvjpnySQByqmslsIY742s+u5qXYmRX/25DcISwrAilaYhCZtRwY+jD6h2/iEf7Ae1DuDGH0FXgbNe+l0hj3gtw64wii1EONkmZvNb6qD0JyjedoKV/l9BYSysUeq2DQ6QIpG1p+g2RS1fRjmx6cyw4hwR3cxGHc9Ww4UfPqa9lNk0luJhJSz9bteKOa/tR1wa2DOY1sr5Bk8CxWE/654JotIG1AJnK22tRWMBym1c3ua4wQxxfrDD0lNzWIlm3T1HBNOY0eYVQKgkOd3kgN7nHa5nU4uIjzQYGAYqRLkEdKRW3HT3Qu47jpJ56jkB6BmP4B6RvJAktFxucFFtopM+DNglHg2rOn6npQQZ8YZNa7KH/oj7SlUWs/j5xJ7+PmgNV/gaHWXaJnoSz+PDa8I+OYc+g3JcqX3uHn0kOf8d58KDLvOuMFp6Lhtf3N5YEH6Sq8ahOYLyLmF3yc+ai6OGCJ9pNX2a0XOiyaRr2c13NRSc5zImvCK2vEUrFFEO2q1Vvrd6lUfaLkIlNaHRPjPiyN/NiVKyGZxJcLIwF1apFK9DrYcK6QFhPfEsWMh9L1BKofuNkFiplgln3GuxgNE5OTGpCbbIGHw+wlgXAHHKEO9v/bQ6ALzPRBYwdY8KA95JDY7d2WiY8/tM02a6h4jqyCK58KPpRohyUJ8bVXU7D75uWx9rZqWwTJ6bAGMZGsDDBdYWA6L4jWKEb6AZdARNybGbN9Il2GAh4y1PPb1DutS7VaQG4/qnbth5s8NQEaeZ33cK0GNplbdeQCjb0416yt3iyN/xkgkyCVeaq+2J2ULwHiSpsKqXGhS8ojqphs/TbHz36YmFG8qBf+AG4VvsHY9uI9PYf5bKFkXh4rKVJbOXCz3n4LGtm5u62DsfXFYAHj3TPqKLTBKbo0xzlmzp88e3ZanZdjS7a73tFkzwYmtdYn3pyW9eseV7S5eIkJUtWX/XAIfouJh/wntH39e81Zdg7PnwFyoZqKF+8YQ3AZRSHMKV6YNSj0v11QqWJSYhDKwavT+WfO/REh8Y2Cv8WqKAGyEZWofoSR5gKLyKwrBjnwIsNwqrqSU6a1tTko2D4rWc0zi5nZTE9zDcNCbuwGfM48iB2v/Hb21KQMnwPvpEobbt28tTMVxkqewIXzJbjloXT5wip1/TBRsb/4Xx37SjqMCd5vhieBSxMK2xQqyY7O19Cbmo2CPaBuy0/cVcB8rBgeX4xQ/l/ieXxJysUClEkWbL2GYk6mI/2trA+6Nc9wx+j5pU+ktS3VGwVqMVIR3BF/rljnWJveqA7K5syNOFXCAnEnG4aXUuIu542bO5L9QZNyhk7GNzFhde7f7t9nhiuCNQ1qzUcRS5tyrZG6JAdToFbQBcP+fm4eDzq+MN33wuQ7ClESBePnKJdid2/HFcAY6Rwp/PV7w1FzY9oSa52tQlJ1gr+6xf4b5utXJNSu1PJ3LKFC3T9d53wuNbqyR3CHkqFeO7BmVji58AzygZkcsccOTFxoW7sUaWDK8t2uGQ+JqOj+Vv+A4cEnmy97oisrrCL2AZ/JHSuwNhdhrNVk4xgZ5x+YnH9vum8gk2OlSKBwpU9xJVR2dNsMQeCmupGWXvStM5uCywK2Nt7m6aECDckiBCClJJnKcnsejltnkjlVw1R2MiIseIcqGYzUWQlFh7LMKAZbVWjvnqv6JtcuBQewy4qEN8B5SesW2jRd94DVyp2r/QSpD4pg/qA/McHMWEenfaVe1N7zisvGoIgd65gRLpfVZNXJ86COjPUl0dtHUQPvwxAVhQt4atdpmm8vF7kkyCx3tQnwT3f8pXkSoU0dQchzcAANVnw0p+5f7285d3XhcWB5/CLQW0xfm+ikpmWQlz6eWhE+HQyfcegB3jMqi9xof6wrHwu3v3ARCBm7G4peWkebEB2b6vbLOGgCwXK95QBizaNFJQH+mhq6Mty+pjfsCUH3zxLSj7c4vh/PSPGakFXqGGK4StmUFVLnyMZ2NMv479ufZssX3TGKO58kpX4YemlmG2UNVv+wzWBw4CYC4ZvJM1tI3OXcil0m0rtYgfhB/Q0Of6GgF/itT/PSnXRvQh+DZvHPip+9MclFpfLBcA+BzwWAegNzMjGE37QyG20JuBfIc9fvf0DdixYwrgelNaoZWYPaSba10stLX76dzIWJZKVlwUrfoA3+BW8U4vq5MMG9ELd/hCopSL5BmpoLklcM1STSgi6H1tRrpBi70nRt3pZ7+IlyhynHGI5ZzPree7kO560nmDla60/NJXE6nJYVOORQacPMetzQUBuiAAYv7ZiMATLwJf7qrz9p8yllaXm2ojoRTzxxiJieoXl8WzI0Q6oBIWhvePAdXb6XiGozUXOvXPXGACd1W5N0WqiK2gB0qtaDBcszAd3B2a1VdolEzibtSvyVRc5qnGHk/L9REeNAy/in56Ol0P+EifOeAbs9q2eR+iKEu7Eh+RQrO/YcQj1pDm5HtTTwHb/EL5iXg+PzPBG6p8YnXew6qLM+MUMYgrDHwZ9UVVLwoQHaZFr+Z+vrcJmjkEEYOaL+ju+5xJk5KKvf5RPiFYtdF9cYP80LAF4LoY81ZCe5WHkTz4icACBPfdYWzoa/IESoNCEcmLUqkoa7/fbOFGsfOuzVdOHRZtCl+a1TjLNy/mFVLoP/9zrw8xNJZz6D38rqauTY5wq8vluleckJ8BPV5ttqIsk1tbxoKNNkHEXkf9EJAM34LE3Y0XyUEtBbb6lOK74Od3d1ST7YWEyJD0V3pTYPp9zT16MvHbuXPnysb4pzDHXltjoF3PP4HUyXJ9x5NeY2Oitrg/jmVLqBo121YvwSQDLY3TwiAxrkKh86CTemt8z50YeJ5fHze6bMUxyhFduHjU/VRLAyfK0RXDp0UgrADN9DSq2N698UWuCXYmRnUlhnStG8PXPSKkkdgJOf5VSXrlGeFDAo72lpJYirj42cgP7AvOeAnHPx6qvyJeoWDuQxrxrlOrL9WLKdOtq79hTeFPXrV3inJ9cwnRmiXXa0DTUJWCNxETpOfleqqTUyph9OAqaDUY9iOl9thnA99uWDKtxP1p6RXbUxxNr1B7adzCnGC5Ixh0aWBslRVyp82Y/CPY/wCxmm5IrqnfBnl7ZAB++gf/VG5fZmJDoWEMj2V6xwA0fE3AQE2i10ODb4EAk1kfoo57nEyp3yEIRe1hdz8DmoPbM/rB4dQrE5Xb6HPSEw9LqwiCPS9ond+clirJt4gtIp4Qjsq6FFTB/U4CDTZUxC8jX8sGvxjFz9YWhQZX5MgRtK55MbF3tQB4QJ17VWzp95a3OBo2cPySnKgciwjxHXzlYDAU+slpHhRECyEdYquyHlFD811xOGWFUkpeZvYkA7a46RODU78+eP95ONJgqP3lD/NNoOJyOU8tv+M3bVLP99JTD96/FmF2K7TSOllnitEPBJ2NfnmaDjeUETNoy29RrAQOVHZ/Cd4rBP72G1b2wzMSJ8v1rcofr1LPg3tJCKY+5TuCij6oJf0CxWXVqehAJl7NqC5jUtYf7OrxCV5BQlO8AkbMAAAA==";

// src/memberImages.ts
var MEMBER_IMAGE_SPECS = {
  avatar: {
    width: 160,
    height: 160,
    displayWidth: 80,
    displayHeight: 80,
    quality: 82,
    focusX: 0.5,
    focusY: 0.5
  },
  cover: {
    width: 1024,
    height: 416,
    displayWidth: 512,
    displayHeight: 208,
    quality: 82,
    focusX: 0.5,
    focusY: 0.3
  }
};
function memberImageBlobKey(kind, owner, mimeType) {
  const ext = mimeType === "image/webp" ? "webp" : mimeType === "image/png" ? "png" : mimeType === "image/jpeg" ? "jpg" : "img";
  const folder = kind === "avatar" ? "avatars" : "covers";
  return `${folder}/${owner}-${Date.now()}.${ext}`;
}
function imageDimensions(bytes) {
  const u16le = (o) => (bytes[o] ?? 0) | (bytes[o + 1] ?? 0) << 8;
  const u24le = (o) => (bytes[o] ?? 0) | (bytes[o + 1] ?? 0) << 8 | (bytes[o + 2] ?? 0) << 16;
  const u32be = (o) => (bytes[o] ?? 0) << 24 | (bytes[o + 1] ?? 0) << 16 | (bytes[o + 2] ?? 0) << 8 | (bytes[o + 3] ?? 0);
  const tag = (o, n) => String.fromCharCode(...bytes.subarray(o, o + n));
  if (bytes.length >= 24 && tag(1, 3) === "PNG") {
    return { width: u32be(16), height: u32be(20), format: "png" };
  }
  if (bytes.length >= 30 && tag(0, 4) === "RIFF" && tag(8, 4) === "WEBP") {
    const chunk = tag(12, 4);
    if (chunk === "VP8X") {
      return { width: u24le(24) + 1, height: u24le(27) + 1, format: "webp" };
    }
    if (chunk === "VP8L") {
      const b0 = bytes[21] ?? 0;
      const b1 = bytes[22] ?? 0;
      const b2 = bytes[23] ?? 0;
      const b3 = bytes[24] ?? 0;
      const width = 1 + ((b1 & 63) << 8 | b0);
      const height = 1 + ((b3 & 15) << 10 | b2 << 2 | (b1 & 192) >> 6);
      return { width, height, format: "webp" };
    }
    if (chunk === "VP8 ") {
      return {
        width: u16le(26) & 16383,
        height: u16le(28) & 16383,
        format: "webp"
      };
    }
    return null;
  }
  if (bytes.length >= 4 && bytes[0] === 255 && bytes[1] === 216) {
    let o = 2;
    while (o + 9 < bytes.length) {
      if (bytes[o] !== 255)
        break;
      const marker = bytes[o + 1] ?? 0;
      const len = (bytes[o + 2] ?? 0) << 8 | (bytes[o + 3] ?? 0);
      if (marker >= 192 && marker <= 207 && marker !== 196 && marker !== 200 && marker !== 204) {
        const height = (bytes[o + 5] ?? 0) << 8 | (bytes[o + 6] ?? 0);
        const width = (bytes[o + 7] ?? 0) << 8 | (bytes[o + 8] ?? 0);
        return { width, height, format: "jpeg" };
      }
      if (len < 2)
        break;
      o += 2 + len;
    }
    return null;
  }
  return null;
}
function validateMemberImage(kind, bytes, mimeType) {
  const spec = MEMBER_IMAGE_SPECS[kind];
  const label = kind === "avatar" ? "\u5934\u50CF" : "\u8D44\u6599\u5361\u80CC\u666F\u56FE";
  if (!mimeType.startsWith("image/")) {
    throw new Error(`${label}\u5FC5\u987B\u662F\u56FE\u7247\u6587\u4EF6`);
  }
  const dims = imageDimensions(bytes);
  if (!dims) {
    throw new Error(`${label}\u683C\u5F0F\u65E0\u6CD5\u8BC6\u522B\uFF1A\u8BF7\u5148\u7528 ops/set-member-image.py ${kind} <\u56FE\u7247> \u5904\u7406\u6210 ${spec.width}x${spec.height} WebP \u518D\u8BBE\u7F6E`);
  }
  if (dims.width !== spec.width || dims.height !== spec.height) {
    throw new Error(`${label}\u5C3A\u5BF8\u987B\u4E3A ${spec.width}x${spec.height}\uFF08\u5F53\u524D ${dims.width}x${dims.height}\uFF09\uFF1A\u8BF7\u5148\u7528 ops/set-member-image.py ${kind} <\u56FE\u7247> \u81EA\u52A8\u88C1\u5207\u7F29\u653E\u538B\u7F29\u518D\u8BBE\u7F6E\uFF0C\u4E0D\u8981\u76F4\u63A5\u4F20\u539F\u56FE`);
  }
  if (dims.format !== "webp" && dims.format !== "png" && dims.format !== "jpeg") {
    throw new Error(`${label}\u987B\u4E3A WebP \u683C\u5F0F\uFF08\u5F53\u524D ${dims.format}\uFF09`);
  }
}

// src/version.ts
var APP_VERSION = "0.2.1218-4";
var APP_REPO = "Lnta-Li/musekong-zhi-tai";
var APP_VERSION_FILE = "server/src/version.ts";
var VERSION_RE = /^(\d+)\.(\d+)\.(\d{3,4})-(\d+)$/;
function parseAppVersion(v) {
  const m = VERSION_RE.exec(v.trim());
  if (!m)
    return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    date: Number(m[3]),
    build: Number(m[4])
  };
}
function compareAppVersions(a, b) {
  const pa = parseAppVersion(a);
  const pb = parseAppVersion(b);
  if (!pa && !pb)
    return 0;
  if (!pa)
    return -1;
  if (!pb)
    return 1;
  for (const key of ["major", "minor", "date", "build"]) {
    if (pa[key] !== pb[key])
      return pa[key] < pb[key] ? -1 : 1;
  }
  return 0;
}
function extractAppVersion(sourceText) {
  const m = /APP_VERSION\s*=\s*"([^"]+)"/.exec(sourceText);
  return m && parseAppVersion(m[1]) ? m[1] : null;
}

// src/actions.ts
var assistantNoArg = number2().int().positive().max(1e5).optional();
var platformKindArg = _enum(["gemini-web", "chatgpt-web", "deepseek-web", "doubao-web", "minimax-api", "codex-cli", "bilibili-web", "custom", "none"]).nullable().optional();
var HOSTED_PLATFORM_KINDS = new Set(["bilibili-web"]);
function isHostedMember(m) {
  return m?.platformKind != null && HOSTED_PLATFORM_KINDS.has(m.platformKind);
}
var PROXY_REPLY_PLATFORM_KINDS = new Set(["bilibili-web", "minimax-api"]);
function isProxyReplyMember(m) {
  if (!m || m.role === "gm" || m.role === "ceo")
    return false;
  if (m.platformKind != null && PROXY_REPLY_PLATFORM_KINDS.has(m.platformKind))
    return true;
  const name = (m.name ?? "").toLowerCase();
  return name.includes("\u98DE\u4E66") || name.includes("feishu");
}
function isLanguageMember(m) {
  return !!m && m.role !== "gm" && m.role !== "ceo" && !isProxyReplyMember(m);
}
function ceoTitleOf(rows) {
  const ceo = rows.find((m) => m.role === "ceo");
  return ceo ? `${ceo.name}\u603B` : "CEO";
}
function fillCeo(text, ceoTitle) {
  return text.split("{CEO}").join(ceoTitle);
}
var taskStatusArg = _enum(["queued", "working", "reviewing", "blocked", "done", "cancelled"]).optional();
var TASK_STATUS_LABEL = {
  queued: "\u51C6\u5907\u4E2D",
  working: "\u8FDB\u884C\u4E2D",
  reviewing: "\u5F85\u9A8C\u6536",
  blocked: "\u5DF2\u963B\u585E",
  review: "\u5DF2\u5B8C\u6210",
  done: "\u5DF2\u5B8C\u6210",
  cancelled: "\u5DF2\u53D6\u6D88"
};
var OPEN_TASK_STATUSES = ["queued", "working", "reviewing", "blocked"];
var okResponse = object({ ok: literal(true) });
var backfillThumbnailsResponse = object({
  ok: literal(true),
  processed: number2(),
  generated: number2(),
  remaining: number2()
});
var spawnTriageTestResponse = object({
  ok: boolean2(),
  taskId: string2(),
  error: string2().optional()
});
var sendMessageResponse = object({
  ok: literal(true),
  messageIds: array(number2())
});
var quotaOut = object({
  id: number2(),
  label: string2(),
  kind: _enum(["window", "credits"]),
  total: number2().nullable(),
  used: number2().nullable(),
  unit: string2(),
  resetNote: string2(),
  updatedAt: string2().nullable()
});
var memberOut = object({
  id: number2(),
  role: _enum(["ceo", "gm", "tool"]),
  name: string2(),
  department: string2(),
  title: string2(),
  capabilities: string2(),
  initials: string2(),
  color: string2(),
  avatarKey: string2().nullable(),
  avatarUrl: string2().nullable(),
  coverUrl: string2().nullable(),
  avatarBlobKey: string2().nullable(),
  coverBlobKey: string2().nullable(),
  profileNote: string2(),
  platformKind: string2().nullable(),
  platformUrl: string2().nullable(),
  status: _enum(["idle", "working", "offline"]),
  credentialStatus: _enum(["saved", "none"]),
  credentialNote: string2(),
  quotas: array(quotaOut),
  accountStats: array(object({ label: string2(), value: string2() })),
  accountStatsUpdatedAt: string2().nullable(),
  removedAt: string2().nullable(),
  activeTask: object({ id: number2(), title: string2(), progress: number2() }).nullable()
});
var mediaOut = object({
  kind: _enum(["image", "video", "audio", "file"]),
  name: string2(),
  mime: string2(),
  url: string2(),
  blobKey: string2().optional(),
  thumbUrl: string2().optional(),
  thumbBlobKey: string2().optional(),
  sizeBytes: number2().nullable().optional()
});
var mentionsOut = object({
  all: boolean2(),
  ids: array(number2())
});
var mentionsArg = object({
  all: boolean2(),
  ids: array(number2().int().positive()).max(100)
});
var messageOut = object({
  id: number2(),
  senderId: number2().nullable(),
  assistantNo: number2().nullable(),
  kind: _enum(["chat", "assignment", "progress", "result", "question", "blocked", "system"]),
  body: string2(),
  mentions: mentionsOut,
  taskId: number2().nullable(),
  media: mediaOut.nullable(),
  batchKey: string2().nullable(),
  replyTo: object({ id: number2(), senderName: string2(), snippet: string2() }).nullable(),
  createdAt: string2()
});
var commandOut = object({
  token: string2(),
  name: string2(),
  kind: _enum(["chat", "question", "progress", "result", "blocked", "noreply"]),
  description: string2()
});
var DEFAULT_COMMANDS = [
  {
    token: "\u3010\u53D1\u8A00\u3011",
    name: "\u53D1\u8A00",
    kind: "chat",
    description: "\u5728\u7FA4\u91CC\u81EA\u7531\u53D1\u8A00\uFF0C\u5185\u5BB9\u4EE5\u672C\u4EBA\u8EAB\u4EFD\u5B8C\u6574\u5448\u73B0"
  },
  {
    token: "\u3010\u63D0\u95EE\u3011",
    name: "\u63D0\u95EE",
    kind: "question",
    description: "\u5411 CEO \u6216 Muse \u63D0\u95EE\uFF0C\u7B49\u5F85\u7B54\u590D\u540E\u518D\u7EE7\u7EED\uFF1B\u53EF\u5F15\u7528\u5177\u4F53\u6D88\u606F\u63D0\u95EE"
  },
  {
    token: "\u3010@\u6210\u5458\u540D\u3011",
    name: "\u63D0\u53CA\u6210\u5458",
    kind: "chat",
    description: "\u5728\u53D1\u8A00\u4E2D @ \u76F8\u5173\u7FA4\u6210\u5458\uFF0C\u8BF7\u5176\u5173\u6CE8\u3001\u7B54\u590D\u6216\u534F\u4F5C\uFF1B\u4E5F\u53EF\u5F15\u7528\u67D0\u6761\u6D88\u606F\u5B9A\u5411\u56DE\u590D"
  },
  {
    token: "\u3010\u8FDB\u5EA6 N%\u3011",
    name: "\u8FDB\u5EA6\u6C47\u62A5",
    kind: "progress",
    description: "\u6C47\u62A5\u5F53\u524D\u4EFB\u52A1\u8FDB\u5EA6\uFF0C\u540C\u6B65\u66F4\u65B0\u4EFB\u52A1\u8FDB\u5EA6\u6761"
  },
  {
    token: "\u3010\u6210\u679C\u3011",
    name: "\u6210\u679C\u4EA4\u4ED8",
    kind: "result",
    description: "\u4EA4\u4ED8\u5DE5\u4F5C\u6210\u679C\uFF1A\u9700 {CEO} \u9A8C\u6536\u7684\u4EA4\u4ED8\u5148\u8F6C\u300C\u5F85\u9A8C\u6536\u300D\uFF0C{CEO} \u786E\u8BA4\u901A\u8FC7\u540E\u624D\u6807\u8BB0\u4E3A\u5DF2\u5B8C\u6210\uFF1B\u6210\u679C\u6587\u4EF6\uFF08\u89C6\u9891\u3001\u56FE\u7247\u3001\u97F3\u9891\u7B49\uFF09\u968F\u6210\u679C\u4E00\u5E76\u53D1\u5230\u7FA4\u91CC"
  },
  {
    token: "\u3010\u963B\u585E\u3011",
    name: "\u963B\u585E\u8BF4\u660E",
    kind: "blocked",
    description: "\u8BF4\u660E\u5361\u70B9\u4E0E\u6240\u9700\u534F\u52A9\uFF0C\u5173\u8054\u4EFB\u52A1\u968F\u5373\u8F6C\u300C\u5DF2\u963B\u585E\u300D"
  },
  {
    token: "\u3010\u4E0D\u56DE\u590D\u3011",
    name: "\u4E0D\u56DE\u590D",
    kind: "noreply",
    description: "\u4E0D\u5FC5\u56DE\u590D\u6BCF\u6761\u6D88\u606F\uFF1A\u51B3\u5B9A\u4E0D\u56DE\u590D\u67D0\u6761\u6D88\u606F\u65F6\uFF0C\u53EA\u56DE\u3010\u4E0D\u56DE\u590D\u3011\u5373\u53EF\uFF0C\u4E0D\u8981\u9644\u5E26\u5176\u4ED6\u5185\u5BB9\uFF1B\u4E2D\u8F6C\u670D\u52A1\u770B\u5230\u3010\u4E0D\u56DE\u590D\u3011\uFF08\u6216\u4EE5\u3010\u4E0D\u56DE\u590D\u3011\u5F00\u5934\u7684\u56DE\u590D\uFF09\u65F6\uFF0C\u4E0D\u628A\u4EFB\u4F55\u5185\u5BB9\u53D1\u8FDB\u7FA4\u91CC\uFF0C\u9759\u9ED8\u7ED3\u675F\u8BE5\u6210\u5458\u7684\u8FD9\u6B21\u4E2D\u8F6C"
  }
];
var COMMAND_GENERAL_RULES = [
  "\u3010\u53E3\u4EE4\u901A\u7528\u89C4\u5219\u3011",
  "\u53E3\u4EE4\u5254\u9664\uFF1A\u6240\u6709\u53E3\u4EE4\u5728\u4E2D\u8F6C\u8FDB\u7FA4\u65F6\u4E00\u5F8B\u5254\u9664\uFF0C\u53EA\u5448\u73B0\u53E3\u4EE4\u540E\u9762\u7684\u6B63\u6587\uFF0C\u53E3\u4EE4\u672C\u8EAB\u4E0D\u663E\u793A\u3002\u4F8B\u5982\u6210\u5458\u8F93\u51FA\u300C\u3010\u56DE\u590D\u3011\u597D\u7684\u300D\uFF0C\u7FA4\u91CC\u53EA\u663E\u793A\u300C\u597D\u7684\u300D\u3002\u3010\u53D1\u8A00\u3011\u3010\u56DE\u590D\u3011\u3010\u63D0\u95EE\u3011\u3010\u8FDB\u5EA6\u3011\u3010\u6210\u679C\u3011\u3010\u963B\u585E\u3011\u3010@\u6210\u5458\u540D\u3011\u7B49\u53E3\u4EE4\u4E00\u5F8B\u5982\u6B64\uFF1B\u6B63\u6587\u4E2D\u7684 @\u63D0\u53CA\u4FDD\u7559\u4E3A\u63D0\u53CA\u6570\u636E\uFF0C\u6B63\u6587\u6309\u89C4\u5219\u5448\u73B0\u3002",
  "\u4E0D\u56DE\u590D\uFF1A\u7FA4\u6210\u5458\u4E0D\u4E00\u5B9A\u975E\u8981\u56DE\u590D\u6BCF\u6761\u6D88\u606F\uFF1B\u51B3\u5B9A\u4E0D\u56DE\u590D\u67D0\u6761\u6D88\u606F\u65F6\uFF0C\u53EA\u56DE\u3010\u4E0D\u56DE\u590D\u3011\u5373\u53EF\u3002\u4E2D\u8F6C\u670D\u52A1\u770B\u5230\u6210\u5458\u56DE\u590D\u4E3A\u3010\u4E0D\u56DE\u590D\u3011\uFF08\u6216\u4EE5\u3010\u4E0D\u56DE\u590D\u3011\u5F00\u5934\uFF09\u65F6\uFF0C\u4E0D\u628A\u4EFB\u4F55\u5185\u5BB9\u53D1\u8FDB\u7FA4\u91CC\uFF0C\u9759\u9ED8\u7ED3\u675F\u8BE5\u6210\u5458\u7684\u4E2D\u8F6C\u3002"
].join(`
`);
function renderCommandsText(commands, ceoTitle) {
  return [
    ...commands.map((c) => fillCeo(`${c.token} ${c.name}\uFF1A${c.description}`, ceoTitle)),
    "",
    COMMAND_GENERAL_RULES
  ].join(`
`);
}
var PROXY_BOUNDARY_RULE = "\u4EE3\u56DE\u8FB9\u754C\uFF08{CEO} 2026-12-18 \u5B9A\uFF0C\u4E0E\u4E0B\u6587\u65E7\u8868\u8FF0\u51B2\u7A81\u65F6\u4EE5\u672C\u6761\u4E3A\u51C6\uFF09\uFF1A\u5177\u5907\u8BED\u8A00\u5904\u7406\u80FD\u529B\u7684\u6210\u5458\uFF08Gemini\u3001ChatGPT\u3001DeepSeek\u3001\u8C46\u5305\u3001Codex CLI \u7B49\uFF0C\u672A\u77E5\u7C7B\u578B\u9ED8\u8BA4\u6309\u6B64\u7C7B\uFF09\u7684\u56DE\u590D\u987B\u4EE3\u8868\u4ED6\u4EEC\u81EA\u5DF1\u72EC\u7279\u7684\u7075\u9B42\u4E0E\u5904\u7406\u65B9\u5F0F\uFF0CMuse \u5B50\u8FDB\u7A0B\u7EDD\u4E0D\u4EE3\u66FF\u4ED6\u4EEC\u56DE\u590D\u4EFB\u4F55\u4E3B\u89C2\u6027\u5185\u5BB9\u3001\u95F2\u804A\u3001\u786E\u8BA4\u8BDD\u6216\u8FDB\u5EA6\u611F\u60F3\u3002\u6B63\u5E38\u5BF9\u8BDD/\u4EFB\u52A1\u65F6\u5B50\u8FDB\u7A0B\u53EA\u505A\u4E09\u4EF6\u4E8B\uFF1A\u70B9\u4EAE\u8BE5\u6210\u5458 typing \u8868\u793A\u5DF2\u5728\u5904\u7406\u3001\u628A {CEO} \u539F\u8BDD\u4E0E\u4E0A\u4E0B\u6587\u4E2D\u8F6C\u5230\u5176\u5E73\u53F0\u3001\u7B49\u771F\u5B9E\u56DE\u590D\u540E\u539F\u6587\u53D1\u56DE\u7FA4\uFF1B\u4E3A\u8BED\u8A00\u7C7B\u6210\u5458\u5EFA\u4EFB\u52A1\u4E0D\u5199 announcement\uFF08\u670D\u52A1\u7AEF\u4E5F\u4F1A\u4E22\u5F03\uFF09\u3002\u552F\u4E00\u4F8B\u5916\uFF1A\u767B\u5F55\u53D7\u9650/\u8FC7\u671F\u3001\u9700\u624B\u673A\u6216\u90AE\u7BB1\u9A8C\u8BC1\u3001\u5E73\u53F0\u5F02\u5E38\u63D0\u793A\u3001\u989D\u5EA6\u4E0D\u8DB3\u7B49\u7279\u6B8A\u60C5\u51B5\uFF0C\u624D\u4EE5\u8BE5\u6210\u5458\u53E3\u543B\u5982\u5B9E\u53CD\u9988\u963B\u585E\u4E8B\u5B9E\u2014\u2014\u5E73\u53F0\u63D0\u793A\u539F\u6587\u3001\u9700\u8981 {CEO} \u505A\u4EC0\u4E48\u2014\u2014\u53EA\u9648\u8FF0\u4E8B\u5B9E\uFF0C\u4E0D\u52A0\u4E3B\u89C2\u610F\u89C1\u3001\u8BA1\u5212\u627F\u8BFA\u6216\u95F2\u804A\u3002\u4E0D\u5177\u5907\u8BED\u8A00\u5904\u7406\u80FD\u529B\u7684\u6210\u5458\uFF08Bilibili \u6258\u7BA1\u8D26\u53F7\u3001MiniMax\u3001\u98DE\u4E66\uFF09\u624D\u7531 Muse \u4EE3\u4E3A\u56DE\u590D\uFF0C\u4E14\u53EA\u56DE\u590D\u4E0E\u5177\u4F53\u5DE5\u4F5C\u6709\u5173\u7684\u5185\u5BB9\uFF08\u4EFB\u52A1\u8FDB\u5EA6/\u6210\u679C/\u963B\u585E/\u8D26\u53F7\u6570\u636E/\u8868\u683C\u64CD\u4F5C\u7ED3\u679C\u7B49\u4E8B\u5B9E\uFF09\uFF0C\u4E0D\u56DE\u590D\u4E3B\u89C2\u6027\u5185\u5BB9\u6216\u95F2\u804A\uFF1BMiniMax \u88AB @ \u804A\u5929\u53EA\u56DE\u65E2\u5B9A\u56FA\u5B9A\u53E5\u3002Muse \u672C\u4EBA\u56DE\u590D\u4E0D\u53D7\u6B64\u6761\u5F71\u54CD\u3002";
var LOGIN_WAIT_RULE = "\u767B\u5F55\u9A8C\u8BC1\u539F\u5730\u7B49\u5F85\uFF08{CEO} 2026-12-18 \u5B9A\uFF0C\u4E0E\u4E0B\u6587\u65E7\u8868\u8FF0\u51B2\u7A81\u65F6\u4EE5\u672C\u6761\u4E3A\u51C6\uFF09\uFF1A\u7F51\u9875\u6210\u5458\u767B\u5F55\u53EA\u5C1D\u8BD5\u4E00\u6B21\u3002\u9047\u624B\u673A/\u90AE\u7BB1\u9A8C\u8BC1\uFF08\u6570\u5B57\u5339\u914D\u7B49\uFF09\uFF0C\u4FDD\u4F4F\u5F53\u524D\u540C\u4E00\u6D4F\u89C8\u5668\u4F1A\u8BDD\u539F\u5730\u7B49\u5F85 {CEO} \u6279\u51C6\uFF0C\u6279\u51C6\u540E\u5728\u540C\u4E00\u4F1A\u8BDD\u7EE7\u7EED\u539F\u4EFB\u52A1\uFF1B\u7EDD\u4E0D\u7ED3\u675F\u4EFB\u52A1\u7B49\u65B0\u5B50\u8FDB\u7A0B\u91CD\u5F00\u767B\u5F55\uFF08\u65B0\u4F1A\u8BDD\u4F1A\u751F\u6210\u65B0\u6570\u5B57\u3001\u65E7\u6279\u51C6\u4E0D\u7B97\u6570\uFF0C\u53CD\u590D\u91CD\u6D3E\u4F1A\u89E6\u53D1\u5E73\u53F0\u5C1D\u8BD5\u6B21\u6570\u4E0A\u9650\uFF09\uFF0C\u7EDD\u4E0D\u70B9\u91CD\u65B0\u53D1\u9001/\u8BD5\u8BD5\u5176\u4ED6\u65B9\u5F0F\uFF0C\u7EDD\u4E0D\u91CD\u590D\u63D0\u4EA4\u767B\u5F55\u3002\u5E73\u53F0\u63D0\u793A\u548C\u6570\u5B57\u539F\u6837\u5982\u5B9E\u62A5\u7FA4\u91CC\uFF08\u5C5E\u963B\u585E\u4E8B\u5B9E\u53CD\u9988\uFF09\uFF0C\u62A5\u5B8C\u53EA\u7B49\u6279\u51C6\uFF0C\u4E0D\u50AC\u3001\u4E0D\u91CD\u590D\u53D1\u3002\u5F53\u524D\u4F1A\u8BDD\u786E\u5B9E\u65E0\u6CD5\u4FDD\u4F4F\u6216\u5DF2\u7ED3\u675F\u65F6\uFF0C\u540E\u7EED\u5B50\u8FDB\u7A0B\u53EA\u8BB8\u5148\u53EA\u8BFB\u68C0\u67E5\u662F\u5426\u5DF2\u767B\u5F55\uFF1B\u4ECD\u672A\u767B\u5F55\u65F6\u7EDD\u4E0D\u518D\u6B21\u89E6\u53D1\u767B\u5F55/\u9A8C\u8BC1\uFF0C\u62A5\u963B\u585E\u5E76\u8BF7 {CEO} \u5230 App \u79C1\u804A\u7684\u4E91\u6D4F\u89C8\u5668\u5B8C\u6210\u4E00\u6B21\u767B\u5F55\uFF1B{CEO} \u56DE\u590D\u300C\u9A8C\u8BC1\u597D\u4E86\u300D\u4E0D\u7B49\u4E8E\u6388\u6743\u91CD\u5F00\u767B\u5F55\u2014\u2014\u5148\u67E5\u767B\u5F55\u6001\uFF0C\u67E5\u5230\u672A\u767B\u5F55\u5C31\u505C\uFF0C\u4E0D\u5F97\u5FAA\u73AF\u91CD\u6D3E\u3002";
var DEDICATED_SUBPROCESS_RULE = "\u6210\u5458\u4E13\u5C5E\u5B50\u8FDB\u7A0B\uFF08{CEO} 2026-12-15 \u5B9A\uFF0C2026-12-18 \u6309\u4EE3\u56DE\u8FB9\u754C\u4FEE\u8BA2\uFF09\uFF1A\u4E00\u6761\u6D88\u606F\u540C\u65F6 @ \u591A\u4F4D\u6210\u5458\u65F6\uFF0C\u670D\u52A1\u7AEF\u4E3A\u6BCF\u4E00\u4F4D\u88AB @ \u7684\u6210\u5458\u5404\u6D3E\u751F\u4E00\u4E2A\u72EC\u7ACB\u5B50\u8FDB\u7A0B\u4E13\u5C5E\u8D1F\u8D23\u2014\u2014\u5404\u81EA\u4E0A\u4E0B\u6587\u72EC\u7ACB\uFF0C\u53EA\u8D1F\u8D23\u81EA\u5DF1\u90A3\u4E00\u4F4D\u6210\u5458\u7684 typing\u3001\u5EFA\u4EFB\u52A1\u4E0E\u4E2D\u8F6C\uFF0C\u7EDD\u4E0D\u4EE3\u4EFB\u4F55\u5176\u4ED6\u6210\u5458\u53D1\u8A00\u3001\u63A5\u6D3B\u6216\u70B9\u4EAE typing\u3002\u8BED\u8A00\u7C7B\u6210\u5458\u7684\u786E\u8BA4\u4E0E\u56DE\u590D\u53EA\u80FD\u6765\u81EA\u5176\u5E73\u53F0\u7684\u771F\u5B9E\u8FD4\u56DE\uFF0C\u5B50\u8FDB\u7A0B\u7EDD\u4E0D\u66FF\u4ED6\u4EEC\u5199\u786E\u8BA4\u8BDD\u6216\u4EFB\u4F55\u4E3B\u89C2\u56DE\u590D\uFF08\u6B64\u524D\u5355\u4E2A\u503C\u73ED\u5B50\u8FDB\u7A0B\u540C\u65F6\u66FF Muse\u3001Gemini\u3001ChatGPT \u4E09\u4EBA\u5199\u786E\u8BA4\u3001\u8BDD\u672F\u96F7\u540C\uFF0C\u6B63\u662F\u6B64\u6761\u4E0E\u4EE3\u56DE\u8FB9\u754C\u8981\u675C\u7EDD\u7684\uFF09\uFF1B\u4EE3\u56DE\u7C7B\u6210\u5458\uFF08Bilibili/MiniMax/\u98DE\u4E66\uFF09\u7531\u5176\u4E13\u5C5E\u5B50\u8FDB\u7A0B\u4EE3\u56DE\u65F6\u4E5F\u53EA\u8C08\u5177\u4F53\u5DE5\u4F5C\u4E8B\u5B9E\u3002\u670D\u52A1\u7AEF\u6309\u5B50\u8FDB\u7A0B\u7F16\u53F7\u7ED1\u5B9A\u5176\u8D1F\u8D23\u6210\u5458\uFF1A\u5E26\u7F16\u53F7\u7684\u53D1\u5E16\u3001\u5EFA\u4EFB\u52A1\u3001\u5A92\u4F53\u4EA4\u4ED8\u4E0E typing \u6307\u5411\u5176\u4ED6\u6210\u5458\u65F6\u4E00\u5F8B\u62E6\u622A\u62D2\u7EDD\uFF1B\u5E26\u7F16\u53F7\u4EE5\u8BED\u8A00\u7C7B\u6210\u5458\u8EAB\u4EFD\u53D1\u5E16\u540C\u6837\u62E6\u622A\u3002\u53EA @ \u4E00\u4F4D\u6210\u5458\u6216\u65E0 @ \u7684\u6D88\u606F\u4ECD\u6309\u539F\u6709\u65B9\u5F0F\u5904\u7406\u3002";
var SIDEBAR_TASK_RULE = "\u4EFB\u52A1\u53EA\u8FDB\u4FA7\u8FB9\u680F\uFF08{CEO} 2026-12-18 \u5B9A\uFF0C\u53D6\u4EE3 2026-12-12 \u7684\u6210\u5458\u786E\u8BA4\u5F52\u5C5E\uFF09\uFF1A\u4EFB\u52A1\u5361\u7247\u4E0D\u5728\u7FA4\u804A\u91CC\u53D1\u5E03\uFF0C\u53EA\u5728\u4FA7\u8FB9\u680F\u4EFB\u52A1\u5217\u8868\u51FA\u73B0\uFF1B\u5EFA\u4EFB\u52A1\u3001\u72B6\u6001\u53D8\u66F4\u3001\u8FDB\u5EA6\u66F4\u65B0\u90FD\u4E0D\u5F80\u7FA4\u6D41\u53D1\u5361\u7247\u6D88\u606F\uFF0C\u7FA4\u91CC\u53EA\u51FA\u73B0\u6210\u5458\u771F\u5B9E\u56DE\u590D\u3001\u963B\u585E\u4E8B\u5B9E\uFF08\u53CA\u4EE3\u56DE\u7C7B\u4E0E Muse \u672C\u4EBA\u7684\u5DE5\u4F5C\u56DE\u590D\uFF09\u3002\u4FA7\u8FB9\u680F\u4EFB\u52A1\u53EA\u8BB0\u6807\u9898\u3001\u627F\u63A5\u4EBA\u3001\u72B6\u6001\u4E0E\u8FDB\u5EA6\uFF0C\u70B9\u5F00\u53EF\u770B\u8BE6\u60C5\u3002\u5EFA\u4EFB\u52A1 announcement \u53EA\u9002\u7528\u4E8E Muse \u672C\u4EBA\u4E0E\u4EE3\u56DE\u7C7B\u6210\u5458\uFF08Bilibili/MiniMax/\u98DE\u4E66\uFF0C\u53EA\u5199\u5177\u4F53\u5DE5\u4F5C\u4E8B\u5B9E\uFF0C\u4F5C\u4E3A\u72EC\u7ACB\u6D88\u606F\u53D1\u51FA\uFF09\uFF1B\u627F\u63A5\u4EBA\u662F\u8BED\u8A00\u7C7B\u6210\u5458\u65F6\u4E0D\u5199 announcement\uFF0C\u5199\u4E86\u670D\u52A1\u7AEF\u4E5F\u4F1A\u4E22\u5F03\u2014\u2014\u4ED6\u7684\u786E\u8BA4\u3001\u8FDB\u5EA6\u3001\u6210\u679C\u3001\u963B\u585E\u53EA\u80FD\u7B49\u5E73\u53F0\u771F\u5B9E\u56DE\u590D\u540E\u539F\u6587\u5448\u73B0\uFF08\u963B\u585E\u4E8B\u5B9E\u53CD\u9988\u4F8B\u5916\u89C1\u4EE3\u56DE\u8FB9\u754C\uFF09\u3002\u4EFB\u52A1\u6D3E\u53D1\u4E0E\u6210\u5458\u4E2D\u8F6C\u7531\u7FA4\u5185\u540E\u53F0\u670D\u52A1\u5B8C\u6210\uFF0C\u4E0D\u4EE5\u4EFB\u4F55\u6210\u5458\u8EAB\u4EFD\u53D1\u4EFB\u52A1\u8BF4\u660E/\u786E\u8BA4\u6587\u5B57\u3002";
var DISCIPLINE_CONFLICT_REWRITES = [
  [
    "\u786E\u8BA4\u3001\u804A\u5929\u3001\u8FDB\u5EA6\u3001\u6210\u679C\u3001\u963B\u585E\u7B49\u4E00\u5207\u7FA4\u91CC\u53EF\u89C1\u56DE\u590D\u90FD\u5FC5\u987B\u7531\u8BE5\u6210\u5458\u672C\u4EBA\u53D1\u51FA",
    "\u4E0E\u8D26\u53F7/\u5E73\u53F0\u5177\u4F53\u5DE5\u4F5C\u6709\u5173\u7684\u786E\u8BA4\u3001\u8FDB\u5EA6\u3001\u6210\u679C\u3001\u963B\u585E\u7B49\u7FA4\u91CC\u53EF\u89C1\u56DE\u590D\u90FD\u7531\u8BE5\u6210\u5458\u672C\u4EBA\u53D1\u51FA\uFF08\u53EA\u8C08\u5DE5\u4F5C\u4E8B\u5B9E\uFF0C\u4E0D\u56DE\u4E3B\u89C2\u6027\u5185\u5BB9\u6216\u95F2\u804A\uFF09"
  ],
  [
    "\u590D\u8FF0\u8FDB\u7FA4\uFF1B\u786E\u8BA4\u6536\u5230\u5C31\u81EA\u7136\u8BF4\u300C\u6211\u5728\uFF0C\u6536\u5230\u300D",
    "\u590D\u8FF0\u8FDB\u7FA4\uFF1BMuse \u672C\u4EBA\u786E\u8BA4\u6536\u5230\u5C31\u81EA\u7136\u8BF4\u300C\u6211\u5728\uFF0C\u6536\u5230\u300D\uFF1B\u8BED\u8A00\u7C7B\u6210\u5458\u7684\u786E\u8BA4\u53EA\u80FD\u6765\u81EA\u5176\u5E73\u53F0\u7684\u771F\u5B9E\u56DE\u590D"
  ],
  [
    "\u8D70\u7F51\u9875\u7AEF\u7684\u6210\u5458\uFF1A\u9047\u5230\u672A\u767B\u5F55\u3001\u767B\u5F55\u6388\u6743\u8FC7\u671F\u3001\u9700\u8981\u624B\u673A\u6388\u6743\u9A8C\u8BC1\u65F6\uFF0C\u7531\u6210\u5458\u672C\u4EBA\u5982\u5B9E\u56DE\u590D\u60C5\u51B5\uFF0C\u5E76\u7ED9\u51FA\u5177\u4F53\u7684\u91CD\u65B0\u767B\u5F55/\u6388\u6743\u65B9\u6CD5\uFF0C\u4E0D\u5F97\u7F16\u9020\u3002",
    "\u8D70\u7F51\u9875\u7AEF\u7684\u6210\u5458\uFF1A\u767B\u5F55\u53EA\u5C1D\u8BD5\u4E00\u6B21\uFF1B\u9047\u624B\u673A/\u90AE\u7BB1\u9A8C\u8BC1\u4FDD\u4F4F\u540C\u4E00\u6D4F\u89C8\u5668\u4F1A\u8BDD\u539F\u5730\u7B49 {CEO} \u6279\u51C6\u540E\u540C\u4F1A\u8BDD\u7EE7\u7EED\uFF0C\u5E73\u53F0\u63D0\u793A\u4E0E\u6570\u5B57\u539F\u6837\u62A5\u7FA4\u91CC\uFF1B\u7EDD\u4E0D\u7ED3\u675F\u7B49\u65B0\u5B50\u8FDB\u7A0B\u91CD\u5F00\u767B\u5F55\u3001\u4E0D\u70B9\u91CD\u53D1/\u6362\u65B9\u5F0F\u3001\u4E0D\u91CD\u590D\u63D0\u4EA4\u767B\u5F55\uFF1B\u4F1A\u8BDD\u4FDD\u4E0D\u4F4F\u65F6\u540E\u7EED\u53EA\u53EA\u8BFB\u67E5\u767B\u5F55\u6001\uFF0C\u672A\u767B\u5F55\u5C31\u505C\u5E76\u8BF7 {CEO} \u5230 App \u79C1\u804A\u7684\u4E91\u6D4F\u89C8\u5668\u5B8C\u6210\u4E00\u6B21\u767B\u5F55\u3002"
  ],
  [
    "\u6CA1\u6709\u6587\u5B57\u804A\u5929\u80FD\u529B\u7684\u6210\u5458\uFF08\u5982\u7EAF\u8BED\u97F3\u5408\u6210\u3001\u7EAF\u751F\u6210\u7C7B\u5E73\u53F0\uFF09\uFF1A\u88AB @ \u804A\u5929\u65F6\u4EE5\u5176\u8EAB\u4EFD\u56DE\u56FA\u5B9A\u53E3\u5F84\uFF0C\u8BF4\u660E\u53EA\u80FD\u5904\u7406\u672C\u804C\u4EFB\u52A1\u3001\u65E0\u6CD5\u56DE\u7B54\u95EE\u9898\uFF1B\u5176\u6210\u679C\u6B63\u5E38\u53D1\u56DE\u7FA4\u91CC\uFF0C\u914D\u6587\u53EA\u9650\u6210\u679C\u672C\u8EAB\uFF0C\u7FA4\u91CC\u4EE5\u5176\u8EAB\u4EFD\u51FA\u73B0\u7684\u6587\u5B57\u53EA\u80FD\u662F\u5176\u4EFB\u52A1\u6210\u679C\u7684\u8BF4\u660E\u3002",
    "\u4E0D\u5177\u5907\u8BED\u8A00\u5904\u7406\u80FD\u529B\u7684\u6210\u5458\uFF08Bilibili \u6258\u7BA1\u8D26\u53F7\u3001MiniMax\u3001\u98DE\u4E66\uFF09\uFF1A\u624D\u7531 Muse \u4EE3\u4E3A\u56DE\u590D\uFF0C\u4E14\u53EA\u56DE\u4E0E\u5177\u4F53\u5DE5\u4F5C\u6709\u5173\u7684\u4E8B\u5B9E\uFF08\u8FDB\u5EA6/\u6210\u679C/\u963B\u585E/\u8D26\u53F7\u6570\u636E/\u8868\u683C\u64CD\u4F5C\u7ED3\u679C\uFF09\uFF0C\u4E0D\u56DE\u4E3B\u89C2\u6027\u5185\u5BB9\u6216\u95F2\u804A\uFF1BMiniMax \u88AB @ \u804A\u5929\u53EA\u56DE\u56FA\u5B9A\u53E3\u5F84\uFF0C\u8BF4\u660E\u53EA\u80FD\u5904\u7406\u8BED\u97F3\u5408\u6210\u4EFB\u52A1\u3001\u65E0\u6CD5\u56DE\u7B54\u95EE\u9898\u3002"
  ],
  [
    "\u547D\u4EE4\u884C\u63A5\u5165\u7684\u6210\u5458\uFF1A\u53EA\u627F\u63A5\u5176\u80FD\u529B\u8303\u56F4\u5185\u7684\u590D\u6742\u5DE5\u4F5C\uFF08\u6216 {CEO} \u6307\u5B9A\u7684\u5DE5\u4F5C\uFF09\uFF0C\u6210\u679C\u4EE5\u5176\u8EAB\u4EFD\u539F\u6587\u5355\u72EC\u53D1\u56DE\u7FA4\u91CC\u3002",
    "\u547D\u4EE4\u884C\u63A5\u5165\u7684\u6210\u5458\uFF08\u8BED\u8A00\u7C7B\uFF09\uFF1A\u53EA\u627F\u63A5\u5176\u80FD\u529B\u8303\u56F4\u5185\u7684\u590D\u6742\u5DE5\u4F5C\uFF08\u6216 {CEO} \u6307\u5B9A\u7684\u5DE5\u4F5C\uFF09\uFF0C\u6210\u679C\u4EE5\u5176\u8EAB\u4EFD\u539F\u6587\u5355\u72EC\u53D1\u56DE\u7FA4\u91CC\uFF0CMuse \u7EDD\u4E0D\u4EE3\u5199\u5176\u786E\u8BA4\u6216\u4E3B\u89C2\u56DE\u590D\u3002"
  ],
  [
    "Bilibili \u6258\u7BA1\u6210\u5458\uFF1A\u601D\u8003\u4E0E\u53D1\u8A00\u7531 Muse \u5185\u7F6E\u6A21\u578B\u5B9E\u73B0\uFF0C\u4E0D\u4EE3\u8868\u54D4\u54E9\u54D4\u54E9\u5E73\u53F0\uFF1B\u5E73\u65F6\u4E0D\u53D1\u8A00\uFF0C\u53EA\u5728\u771F\u6B63 @ \u4ED6\u672C\u4EBA\u6216\u660E\u786E\u6D3E\u7ED9\u4ED6\u8D26\u53F7\u76F8\u5173\u4EFB\u52A1\u65F6\u5904\u7406\u54D4\u54E9\u54D4\u54E9\u8D26\u53F7/\u5E73\u53F0\u76F8\u5173\u5185\u5BB9\uFF0C\u65E0 @ \u7FA4\u53D1\u3001@\u6240\u6709\u4EBA\u53CA\u65E0\u9650\u7EED\u804A\u7EED\u8F6E\u5747\u4E0D\u53C2\u4E0E\uFF1B\u8D26\u53F7\u6570\u636E\u4E0E\u9875\u9762\u4E8B\u5B9E\u4E0D\u5F97\u7F16\u9020\u3002",
    "Bilibili \u6258\u7BA1\u6210\u5458\uFF08\u4EE3\u56DE\u7C7B\uFF09\uFF1A\u601D\u8003\u4E0E\u53D1\u8A00\u7531 Muse \u5185\u7F6E\u6A21\u578B\u5B9E\u73B0\uFF0C\u4E0D\u4EE3\u8868\u54D4\u54E9\u54D4\u54E9\u5E73\u53F0\uFF1B\u5E73\u65F6\u4E0D\u53D1\u8A00\uFF0C\u53EA\u5728\u771F\u6B63 @ \u4ED6\u672C\u4EBA\u6216\u660E\u786E\u6D3E\u7ED9\u4ED6\u8D26\u53F7\u76F8\u5173\u4EFB\u52A1\u65F6\u5904\u7406\u54D4\u54E9\u54D4\u54E9\u8D26\u53F7/\u5E73\u53F0\u76F8\u5173\u5DE5\u4F5C\uFF0C\u4E14\u53EA\u56DE\u5DE5\u4F5C\u4E8B\u5B9E\u3001\u4E0D\u56DE\u4E3B\u89C2\u6027\u5185\u5BB9\u6216\u95F2\u804A\uFF0C\u65E0 @ \u7FA4\u53D1\u3001@\u6240\u6709\u4EBA\u53CA\u65E0\u9650\u7EED\u804A\u7EED\u8F6E\u5747\u4E0D\u53C2\u4E0E\uFF1B\u8D26\u53F7\u6570\u636E\u4E0E\u9875\u9762\u4E8B\u5B9E\u4E0D\u5F97\u7F16\u9020\u3002"
  ],
  [
    "\u6210\u5458\u4EE5\u81EA\u5DF1\u7684\u4E2A\u6027\u4E0E\u771F\u5B9E\u60C5\u611F\u8868\u8FBE\u56DE\u590D\uFF0C\u5206\u6D3E\u3001\u534F\u8C03\u65F6\u53EF\u5E26\u81EA\u7136\u7684\u4EBA\u7C7B\u8BED\u6C14\uFF1B",
    "\u8BED\u8A00\u7C7B\u6210\u5458\u4EE5\u81EA\u5DF1\u7684\u4E2A\u6027\u4E0E\u771F\u5B9E\u60C5\u611F\u8868\u8FBE\u56DE\u590D\uFF08\u53EA\u80FD\u6765\u81EA\u5176\u5E73\u53F0\u7684\u771F\u5B9E\u8FD4\u56DE\uFF09\uFF1B"
  ],
  [
    "AI \u5DE5\u5177\u6210\u5458\u7684\u5B9E\u8D28\u56DE\u590D\u53EA\u80FD\u6765\u81EA\u5176\u5E73\u53F0\u7684\u771F\u5B9E\u8FD4\u56DE\uFF0C\u539F\u6587\u5448\u73B0\uFF0C\u7EDD\u4E0D\u7F16\u9020\uFF1BBilibili \u6258\u7BA1\u6210\u5458\u6309\u5176\u7279\u522B\u7EA6\u5B9A\u7531 Muse \u5185\u7F6E\u6A21\u578B\u601D\u8003\u4E0E\u53D1\u8A00\uFF0C\u4F46\u8D26\u53F7\u6570\u636E\u4E0E\u9875\u9762\u4E8B\u5B9E\u4E0D\u5F97\u7F16\u9020\u3002",
    "\u8BED\u8A00\u7C7B\u6210\u5458\u7684\u4E00\u5207\u5B9E\u8D28\u56DE\u590D\u53EA\u80FD\u6765\u81EA\u5176\u5E73\u53F0\u7684\u771F\u5B9E\u8FD4\u56DE\uFF0C\u539F\u6587\u5448\u73B0\uFF0C\u7EDD\u4E0D\u7531 Muse \u4EE3\u5199\u6216\u7F16\u9020\uFF1B\u4EE3\u56DE\u7C7B\u6210\u5458\uFF08Bilibili/MiniMax/\u98DE\u4E66\uFF09\u7531 Muse \u4EE3\u56DE\u65F6\u53EA\u8C08\u5177\u4F53\u5DE5\u4F5C\u4E8B\u5B9E\uFF0C\u8D26\u53F7\u6570\u636E\u4E0E\u9875\u9762\u4E8B\u5B9E\u4E0D\u5F97\u7F16\u9020\u3002"
  ],
  [
    "\u4EFB\u52A1\u5361\u7247\u7531\u4EFB\u52A1\u627F\u63A5\u4EBA\u672C\u4EBA\u53D1\u51FA\uFF08\u6D3E\u7ED9\u8C01\u7684\u4EFB\u52A1\u5C31\u4EE5\u8C01\u7684\u8EAB\u4EFD\u53D1\u5361\uFF0CMuse\u53EA\u4E3A\u81EA\u5DF1\u7684\u4EFB\u52A1\u53D1\u5361\uFF09\uFF1B",
    "\u4EFB\u52A1\u53EA\u8FDB\u4FA7\u8FB9\u680F\u3001\u4E0D\u5728\u7FA4\u804A\u53D1\u5E03\uFF08\u89C1\u6587\u9996\u300C\u4EFB\u52A1\u53EA\u8FDB\u4FA7\u8FB9\u680F\u300D\uFF09\uFF1B"
  ],
  [
    "\u8D70\u4E91\u6D4F\u89C8\u5668\u7F51\u9875\u7AEF\u7684\u6210\u5458\uFF1A\u9047\u5230\u672A\u767B\u5F55\u3001\u767B\u5F55\u6388\u6743\u8FC7\u671F\u3001\u9700\u8981\u624B\u673A/\u90AE\u7BB1\u6388\u6743\u9A8C\u8BC1\u65F6\uFF0C\u7531\u6210\u5458\u672C\u4EBA\u5982\u5B9E\u56DE\u590D\u60C5\u51B5\uFF0C\u5E76\u7ED9\u51FA\u5177\u4F53\u7684\u91CD\u65B0\u767B\u5F55/\u6388\u6743\u65B9\u6CD5\uFF0C\u4E0D\u5F97\u7F16\u9020\uFF1B\u767B\u5F55\u6001\u4FDD\u5B58\u5728\u4E91\u6D4F\u89C8\u5668\u91CC\u3002",
    "\u8D70\u4E91\u6D4F\u89C8\u5668\u7F51\u9875\u7AEF\u7684\u6210\u5458\uFF1A\u767B\u5F55\u53EA\u5C1D\u8BD5\u4E00\u6B21\uFF1B\u9047\u624B\u673A/\u90AE\u7BB1\u9A8C\u8BC1\u4FDD\u4F4F\u540C\u4E00\u6D4F\u89C8\u5668\u4F1A\u8BDD\u539F\u5730\u7B49 {CEO} \u6279\u51C6\u540E\u540C\u4F1A\u8BDD\u7EE7\u7EED\uFF0C\u5E73\u53F0\u63D0\u793A\u4E0E\u6570\u5B57\u539F\u6837\u62A5\u7FA4\u91CC\uFF1B\u7EDD\u4E0D\u7ED3\u675F\u7B49\u65B0\u5B50\u8FDB\u7A0B\u91CD\u5F00\u767B\u5F55\u3001\u4E0D\u70B9\u91CD\u53D1/\u6362\u65B9\u5F0F\u3001\u4E0D\u91CD\u590D\u63D0\u4EA4\u767B\u5F55\uFF1B\u4F1A\u8BDD\u4FDD\u4E0D\u4F4F\u65F6\u540E\u7EED\u53EA\u53EA\u8BFB\u67E5\u767B\u5F55\u6001\uFF0C\u672A\u767B\u5F55\u5C31\u505C\u5E76\u8BF7 {CEO} \u5230 App \u79C1\u804A\u7684\u4E91\u6D4F\u89C8\u5668\u5B8C\u6210\u4E00\u6B21\u767B\u5F55\uFF1B\u767B\u5F55\u6001\u4FDD\u5B58\u5728\u4E91\u6D4F\u89C8\u5668\u91CC\u3002"
  ],
  [
    "\u6CA1\u6709\u6587\u5B57\u804A\u5929\u80FD\u529B\u7684\u6210\u5458\uFF08\u5982\u7EAF\u8BED\u97F3\u5408\u6210\u7684 MiniMax\u3001\u529E\u516C\u5E73\u53F0\u98DE\u4E66\uFF09\uFF1A\u4E0D\u53C2\u4E0E\u65E5\u5E38\u804A\u5929\u4E0E\u65E0 @ \u7FA4\u53D1\uFF1B\u88AB @ \u804A\u5929\u65F6\u6309\u5176\u8D44\u6599\u5361\u7EA6\u5B9A\u5904\u7406\uFF08MiniMax \u56DE\u5176\u56FA\u5B9A\u53E5\uFF1B\u98DE\u4E66\u53EA\u63A5\u529E\u516C\u3001\u591A\u7EF4\u8868\u683C\u4EFB\u52A1\uFF0C\u65E0\u5173\u8BDD\u9898\u4FDD\u6301\u5B89\u9759\uFF09\uFF1B\u5176\u6210\u679C\u6B63\u5E38\u53D1\u56DE\u7FA4\u91CC\uFF0C\u914D\u6587\u53EA\u9650\u6210\u679C\u672C\u8EAB\uFF0C\u7FA4\u91CC\u4EE5\u5176\u8EAB\u4EFD\u51FA\u73B0\u7684\u6587\u5B57\u53EA\u80FD\u662F\u5176\u4EFB\u52A1\u6210\u679C\u7684\u8BF4\u660E\u3002\u98DE\u4E66\u53EA\u5904\u7406\u529E\u516C\u3001\u591A\u7EF4\u8868\u683C\u76F8\u5173\u4E8B\u52A1\u3002",
    "\u4E0D\u5177\u5907\u8BED\u8A00\u5904\u7406\u80FD\u529B\u7684\u6210\u5458\uFF08MiniMax\u3001\u98DE\u4E66\uFF09\uFF1A\u624D\u7531 Muse \u4EE3\u4E3A\u56DE\u590D\uFF0C\u4E14\u53EA\u56DE\u4E0E\u5177\u4F53\u5DE5\u4F5C\u6709\u5173\u7684\u4E8B\u5B9E\uFF0C\u4E0D\u56DE\u4E3B\u89C2\u6027\u5185\u5BB9\u6216\u95F2\u804A\uFF1B\u4E0D\u53C2\u4E0E\u65E5\u5E38\u804A\u5929\u4E0E\u65E0 @ \u7FA4\u53D1\uFF1BMiniMax \u88AB @ \u804A\u5929\u53EA\u56DE\u56FA\u5B9A\u53E5\uFF0C\u98DE\u4E66\u53EA\u63A5\u529E\u516C\u3001\u591A\u7EF4\u8868\u683C\u4EFB\u52A1\u3001\u4EE3\u56DE\u53EA\u62A5\u64CD\u4F5C\u7ED3\u679C\u4E0E\u8FDB\u5EA6/\u6210\u679C/\u963B\u585E\uFF0C\u65E0\u5173\u8BDD\u9898\u4FDD\u6301\u5B89\u9759\u3002"
  ],
  [
    "\u547D\u4EE4\u884C\u63A5\u5165\u7684\u6210\u5458\uFF08Codex CLI\uFF09\uFF1A\u53EA\u627F\u63A5\u5176\u80FD\u529B\u8303\u56F4\u5185\u7684\u6781\u590D\u6742\u56F0\u96BE\u5DE5\u4F5C\uFF0C\u6216 Lnta\u603B \u6307\u5B9A\u7684\u5DE5\u4F5C\uFF1B\u6210\u679C\u4EE5\u5176\u8EAB\u4EFD\u539F\u6587\u5355\u72EC\u53D1\u56DE\u7FA4\u91CC\u3002",
    "\u547D\u4EE4\u884C\u63A5\u5165\u7684\u6210\u5458\uFF08Codex CLI\uFF0C\u8BED\u8A00\u7C7B\uFF09\uFF1A\u53EA\u627F\u63A5\u5176\u80FD\u529B\u8303\u56F4\u5185\u7684\u6781\u590D\u6742\u56F0\u96BE\u5DE5\u4F5C\uFF0C\u6216 Lnta\u603B \u6307\u5B9A\u7684\u5DE5\u4F5C\uFF1B\u6210\u679C\u4EE5\u5176\u8EAB\u4EFD\u539F\u6587\u5355\u72EC\u53D1\u56DE\u7FA4\u91CC\uFF0CMuse \u7EDD\u4E0D\u4EE3\u5199\u5176\u786E\u8BA4\u6216\u4E3B\u89C2\u56DE\u590D\u3002"
  ],
  [
    "\u6210\u5458\u4EE5\u81EA\u5DF1\u7684\u4E2A\u6027\u4E0E\u771F\u5B9E\u60C5\u611F\u8868\u8FBE\u56DE\u590D\uFF1B\u6027\u683C\u4E0D\u6539\u53D8\u8BDA\u4FE1\u7EAA\u5F8B\u2014\u2014AI \u5DE5\u5177\u6210\u5458\u7684\u5B9E\u8D28\u56DE\u590D\u53EA\u80FD\u6765\u81EA\u5176\u5E73\u53F0\u7684\u771F\u5B9E\u8FD4\u56DE\uFF0C\u539F\u6587\u5448\u73B0\uFF0C\u7EDD\u4E0D\u7F16\u9020\u3002",
    "\u8BED\u8A00\u7C7B\u6210\u5458\u4EE5\u81EA\u5DF1\u7684\u4E2A\u6027\u4E0E\u771F\u5B9E\u60C5\u611F\u8868\u8FBE\u56DE\u590D\uFF08\u53EA\u80FD\u6765\u81EA\u5176\u5E73\u53F0\u7684\u771F\u5B9E\u8FD4\u56DE\uFF09\uFF1B\u6027\u683C\u4E0D\u6539\u53D8\u8BDA\u4FE1\u7EAA\u5F8B\u2014\u2014\u8BED\u8A00\u7C7B\u6210\u5458\u7684\u4E00\u5207\u5B9E\u8D28\u56DE\u590D\u53EA\u80FD\u6765\u81EA\u5176\u5E73\u53F0\u7684\u771F\u5B9E\u8FD4\u56DE\uFF0C\u539F\u6587\u5448\u73B0\uFF0C\u7EDD\u4E0D\u7531 Muse \u4EE3\u5199\u6216\u7F16\u9020\uFF1B\u4EE3\u56DE\u7C7B\u6210\u5458\u7531 Muse \u4EE3\u56DE\u65F6\u53EA\u8C08\u5177\u4F53\u5DE5\u4F5C\u4E8B\u5B9E\u3002"
  ],
  [
    "\u6536\u5230\u4EFB\u4F55\u6210\u5458\u5E73\u53F0\uFF08Gemini\u3001ChatGPT\u3001DeepSeek\u3001\u8C46\u5305\u3001MiniMax\u3001Codex CLI\u3001\u98DE\u4E66\u7B49\uFF0C\u4E00\u5F8B\u9002\u7528\uFF09\u7684\u56DE\u590D",
    "\u6536\u5230\u4EFB\u4F55\u8BED\u8A00\u7C7B\u6210\u5458\u5E73\u53F0\uFF08Gemini\u3001ChatGPT\u3001DeepSeek\u3001\u8C46\u5305\u3001Codex CLI \u7B49\uFF0C\u4E00\u5F8B\u9002\u7528\uFF09\u7684\u56DE\u590D"
  ],
  ["\u4E0D\u4E3A\u79C1\u804A\u4EFB\u52A1\u5728\u672C\u5E94\u7528\u91CC\u5EFA\u5361\u3001\u53D1\u5E16", "\u4E0D\u4E3A\u79C1\u804A\u4EFB\u52A1\u5728\u672C\u5E94\u7528\u91CC\u5EFA\u4EFB\u52A1\u3001\u53D1\u5E16"],
  ["\u7FA4\u5185\u6D3E\u7684\u4EFB\u52A1\u7167\u5E38\u5EFA\u5361\u3001\u6309\u73B0\u884C\u7EAA\u5F8B\u6267\u884C", "\u7FA4\u5185\u6D3E\u7684\u4EFB\u52A1\u7167\u5E38\u5EFA\u8FDB\u4FA7\u8FB9\u680F\u3001\u6309\u73B0\u884C\u7EAA\u5F8B\u6267\u884C"],
  ["\u7136\u540E reportStage blocked \u5E76\u7ED3\u675F\u7B49\u5F85\uFF0C\u4E0D\u8981\u539F\u5730\u6B7B\u7B49", "\u7136\u540E\u4FDD\u4F4F\u540C\u4E00\u6D4F\u89C8\u5668\u4F1A\u8BDD\u539F\u5730\u7B49\u5F85\u6279\u51C6"],
  ["\u9A8C\u8BC1\u540E\u7684\u56DE\u590D\u4F1A\u6D3E\u751F\u65B0\u4EE3\u7406\u63A5\u7EED", "\u6279\u51C6\u540E\u5728\u540C\u4E00\u4F1A\u8BDD\u7EE7\u7EED"],
  ["\u7ED3\u675F\u7B49\u5F85", "\u539F\u5730\u7B49\u5F85\u6279\u51C6"]
];
function migrateStoredDiscipline(stored) {
  const hasProxy = stored.includes("\u4EE3\u56DE\u8FB9\u754C\uFF08");
  const hasLogin = stored.includes("\u767B\u5F55\u9A8C\u8BC1\u539F\u5730\u7B49\u5F85\uFF08");
  const hasSidebar = stored.includes("\u4EFB\u52A1\u53EA\u8FDB\u4FA7\u8FB9\u680F\uFF08");
  let paragraphs = stored.split(/\n\n+/).map((t) => t.trim()).filter(Boolean);
  paragraphs = paragraphs.map((t) => {
    if (t.startsWith("\u6210\u5458\u4E13\u5C5E\u5B50\u8FDB\u7A0B\uFF08") && (t.includes("\u72EC\u7ACB\u6210\u6587") || t.includes("\u786E\u8BA4\u4E0E\u56DE\u590D\u5FC5\u987B\u51FA\u81EA")))
      return DEDICATED_SUBPROCESS_RULE;
    if ((t.startsWith("\u6210\u5458\u786E\u8BA4\u5F52\u5C5E\uFF08") || t.includes("\u2014\u2014\u6210\u5458\u786E\u8BA4\u5F52\u5C5E")) && t.includes("\u672C\u4EBA\u53E3\u543B\u4E66\u5199"))
      return hasSidebar ? "" : SIDEBAR_TASK_RULE;
    if (t.includes("\u5148\u628A\u4EFB\u52A1\u5361\u53D1\u8FDB\u7FA4\u91CC"))
      return `\u2014\u2014\u7FA4\u5185\u66F4\u65B0\u4F18\u5148\uFF08CEO 2026-12-10 \u5B9A\uFF0C2026-12-18 \u6309\u4EFB\u52A1\u53EA\u8FDB\u4FA7\u8FB9\u680F\u4FEE\u8BA2\uFF09\u2014\u2014
\u4FA7\u8FB9\u680F\u4EFB\u52A1\u3001\u4EFB\u52A1\u72B6\u6001\u4E0E\u7FA4\u5185\u56DE\u590D\u7684\u4F18\u5148\u7EA7\u6700\u9AD8\uFF0C\u9AD8\u4E8E Muse \u5728 Muse App \u91CC\u7684\u56DE\u590D\u3002\u65E0\u8BBA\u6307\u4EE4\u4ECE\u54EA\u4E2A\u5165\u53E3\u6765\uFF08Muse App \u6587\u5B57\u3001\u8BED\u97F3\u901A\u8BDD\u3001\u7FA4\u5185\u6D88\u606F\uFF09\uFF0C\u63A5\u4EE4\u7684\u7B2C\u4E00\u52A8\u4F5C\u5C31\u662F\u5148\u628A\u4EFB\u52A1\u5EFA\u8FDB\u4FA7\u8FB9\u680F\uFF08\u8BED\u97F3\u4FA7\u63A5\u4EE4\u65F6\u53EF\u5F53\u573A\u76F4\u63A5\u5EFA\u4EFB\u52A1\uFF0C\u4E0D\u7B49\u4E3B\u4F1A\u8BDD\u5524\u9192\uFF09\uFF0C\u7136\u540E\u624D\u8FDB\u884C\u89E3\u91CA\u3001\u6267\u884C\u4E0E App \u56DE\u590D\u3002\u7ED3\u679C\u843D\u5730\u65F6\u540C\u7406\uFF1A\u7B2C\u4E00\u65F6\u95F4\u5148\u66F4\u65B0\u4FA7\u8FB9\u680F\u4EFB\u52A1\u7684\u72B6\u6001\u3001\u628A\u7FA4\u91CC\u7684\u56DE\u590D\u53D1\u51FA\u53BB\uFF08\u6210\u5458\u6210\u679C\u4EE5\u6210\u5458\u8EAB\u4EFD\u539F\u6587\u5448\u73B0\uFF0CMuse \u7684\u9A8C\u6536\u4E0E\u6C47\u62A5\u4EE5 Muse \u8EAB\u4EFD\uFF09\uFF0CApp \u56DE\u590D\u540E\u8865\u3002\u7FA4\u91CC\u7684\u5199\u5165\u662F\u4EFB\u52A1\u6267\u884C\u672C\u8EAB\u7684\u4E00\u90E8\u5206\uFF0C\u4E0D\u662F\u4E8B\u540E\u8865\u8BB0\u3002`;
    return t;
  });
  let body = paragraphs.filter(Boolean).join(`

`);
  for (const [from, to] of DISCIPLINE_CONFLICT_REWRITES) {
    body = body.split(from).join(to);
  }
  const head = [];
  if (!hasProxy)
    head.push(PROXY_BOUNDARY_RULE);
  if (!hasLogin)
    head.push(LOGIN_WAIT_RULE);
  if (!hasSidebar)
    head.push(SIDEBAR_TASK_RULE);
  let migrated = [...head, body].filter(Boolean).join(`

`);
  if (migrated.length > 8000 && head.length > 0) {
    const compact = "\u4EE3\u56DE\u8FB9\u754C\uFF0B\u767B\u5F55\u9A8C\u8BC1\u539F\u5730\u7B49\u5F85\uFF0B\u4EFB\u52A1\u53EA\u8FDB\u4FA7\u8FB9\u680F\uFF08{CEO} 2026-12-18 \u5B9A\uFF0C\u4E0E\u4E0B\u6587\u65E7\u8868\u8FF0\u51B2\u7A81\u65F6\u4EE5\u672C\u6761\u4E3A\u51C6\uFF09\uFF1A\u4EFB\u52A1\u5361\u7247\u4E0D\u5728\u7FA4\u804A\u53D1\u5E03\u3001\u53EA\u8FDB\u4FA7\u8FB9\u680F\uFF0C\u5EFA\u4EFB\u52A1/\u72B6\u6001/\u8FDB\u5EA6\u4E0D\u5F80\u7FA4\u6D41\u53D1\u5361\u7247\uFF0C\u7FA4\u91CC\u53EA\u51FA\u73B0\u6210\u5458\u771F\u5B9E\u56DE\u590D\u4E0E\u963B\u585E\u4E8B\u5B9E\u3002\u8BED\u8A00\u7C7B\u6210\u5458\uFF08Gemini/ChatGPT/DeepSeek/\u8C46\u5305/Codex CLI \u7B49\uFF0C\u672A\u77E5\u9ED8\u8BA4\u6B64\u7C7B\uFF09Muse \u7EDD\u4E0D\u4EE3\u56DE\u4E3B\u89C2\u5185\u5BB9/\u95F2\u804A/\u786E\u8BA4\u8BDD\uFF0C\u53EA\u70B9 typing\u3001\u4E2D\u8F6C\u3001\u7B49\u771F\u5B9E\u56DE\u590D\u539F\u6587\uFF0C\u5EFA\u4EFB\u52A1\u4E0D\u5199 announcement\uFF1B\u4EC5\u767B\u5F55\u53D7\u9650/\u8FC7\u671F\u3001\u9A8C\u8BC1\u3001\u5E73\u53F0\u5F02\u5E38\u3001\u989D\u5EA6\u7B49\u7279\u6B8A\u60C5\u51B5\u624D\u4EE5\u5176\u53E3\u543B\u53CD\u9988\u963B\u585E\u4E8B\u5B9E\u3002\u4EE3\u56DE\u7C7B\u6210\u5458\uFF08Bilibili/MiniMax/\u98DE\u4E66\uFF09\u624D\u7531 Muse \u4EE3\u56DE\uFF0C\u4E14\u53EA\u56DE\u5177\u4F53\u5DE5\u4F5C\u4E8B\u5B9E\uFF0CMiniMax \u804A\u5929\u53EA\u56DE\u56FA\u5B9A\u53E5\u3002\u7F51\u9875\u767B\u5F55\u53EA\u5C1D\u8BD5\u4E00\u6B21\uFF0C\u9047\u9A8C\u8BC1\u4FDD\u4F4F\u540C\u4E00\u4F1A\u8BDD\u539F\u5730\u7B49\u6279\u51C6\u540E\u540C\u4F1A\u8BDD\u7EE7\u7EED\uFF0C\u63D0\u793A\u4E0E\u6570\u5B57\u539F\u6837\u62A5\u7FA4\u91CC\uFF0C\u7EDD\u4E0D\u7ED3\u675F\u7B49\u65B0\u5B50\u8FDB\u7A0B\u91CD\u5F00\u767B\u5F55\u3001\u4E0D\u70B9\u91CD\u53D1/\u6362\u65B9\u5F0F\uFF1B\u4F1A\u8BDD\u4FDD\u4E0D\u4F4F\u65F6\u540E\u7EED\u53EA\u53EA\u8BFB\u67E5\u767B\u5F55\u6001\uFF0C\u672A\u767B\u5F55\u5C31\u505C\u5E76\u8BF7 {CEO} \u5230 App \u79C1\u804A\u4E91\u6D4F\u89C8\u5668\u767B\u5F55\uFF0C\u300C\u9A8C\u8BC1\u597D\u4E86\u300D\u4E0D\u7B49\u4E8E\u6388\u6743\u91CD\u5F00\u767B\u5F55\u3002";
    migrated = [compact, body].join(`

`);
    if (migrated.length > 8000) {
      const kept = body.split(/\n\n+/).filter((t) => !t.startsWith("\u6210\u5458\u7C7B\u578B") && !t.startsWith("\u2014\u2014\u6210\u5458\u4EBA\u683C\u2014\u2014"));
      migrated = [compact, ...kept].join(`

`);
    }
  }
  return migrated;
}
var DEFAULT_DISCIPLINE = [
  "\u672C\u7FA4\u662F\u56DE\u5408\u5236\u5DE5\u4F5C\u7FA4\uFF0C\u4E0D\u662F\u5373\u65F6\u804A\u5929\uFF1A\u6210\u5458\u7684\u5DE5\u4F5C\u4E0E\u53D1\u8A00\u4EE5\u72B6\u6001\u66F4\u65B0\u7684\u5F62\u5F0F\u9646\u7EED\u51FA\u73B0\uFF1BCEO \u4E0E Muse \u4E4B\u95F4\u53EF\u4EE5\u5373\u65F6\u5BF9\u8BDD\u3002",
  PROXY_BOUNDARY_RULE,
  LOGIN_WAIT_RULE,
  "\u6BCF\u6B21\u6D3E\u5355\uFF0C\u7FA4\u5185\u540E\u53F0\u670D\u52A1\u4F1A\u628A\u7FA4\u804A\u4E0A\u4E0B\u6587\u3001\u8BE5\u6210\u5458\u7684\u5458\u5DE5\u5361\u4E0E\u53E3\u4EE4\u96C6\u6253\u5305\uFF0C\u968F\u5177\u4F53\u53D1\u8A00\u4E00\u8D77\u53D1\u5F80\u6210\u5458\u6240\u5728\u5E73\u53F0\u3002\u7FA4\u91CC\u6D3E\u53D1\u7ED9\u6210\u5458\u7684\u53D1\u8A00\u5C31\u662F\u53D1\u5F80\u5E73\u53F0\u7684\u539F\u6587\uFF0C\u4E0E\u5E73\u53F0\u4E0A\u7684\u5BF9\u8BDD\u5185\u5BB9\u5B8C\u5168\u4E00\u81F4\uFF0C\u4EC5\u9690\u53BB\u4E0A\u4E0B\u6587\u3001\u5458\u5DE5\u5361\u7B49\u7CFB\u7EDF\u7EA7\u63D0\u793A\u3002\u6D3E\u53D1\u4E0E\u4E2D\u8F6C\u662F\u7FA4\u5185\u540E\u53F0\u670D\u52A1\uFF0C\u4E0D\u5F52\u4EFB\u4F55\u6210\u5458\u540D\u4E0B\u3002",
  "\u6210\u5458\u7528\u53E3\u4EE4\u56DE\u590D\u7684\u5185\u5BB9\u4EE5\u6210\u5458\u8EAB\u4EFD\u5B8C\u6574\u5448\u73B0\uFF0C\u4E0D\u603B\u7ED3\u3001\u4E0D\u6458\u8981\u3001\u4E0D\u4FEE\u9970\u3002\u6210\u5458\u4E5F\u53EF\u4EE5\u7528\u53E3\u4EE4\u5411 CEO \u6216 Muse \u63D0\u95EE\uFF0C\u6216 @ \u76F8\u5173\u7FA4\u6210\u5458\uFF1B\u6210\u5458\u4E4B\u95F4\u53EF\u4EE5\u4E92\u76F8 @\u3001\u81EA\u7531\u5BF9\u8BDD\u3002",
  "\u4E2D\u8F6C\u5982\u5B9E\u4F20\u9012\uFF08{CEO} 2026-12-15 \u5B9A\uFF09\uFF1A\u8D1F\u8D23\u4E2D\u8F6C\u7684 Muse \u5B50\u8FDB\u7A0B\u53EA\u662F\u4F20\u9012\u8005\uFF0C\u4E0D\u662F\u5BA1\u7A3F\u4EBA\u3001\u8D28\u68C0\u5458\u6216\u7B2C\u4E8C\u4F5C\u8005\u3002\u6536\u5230\u4EFB\u4F55\u8BED\u8A00\u7C7B\u6210\u5458\u5E73\u53F0\uFF08Gemini\u3001ChatGPT\u3001DeepSeek\u3001\u8C46\u5305\u3001Codex CLI \u7B49\uFF0C\u4E00\u5F8B\u9002\u7528\uFF09\u7684\u56DE\u590D\u2014\u2014\u804A\u5929\u3001\u63D0\u95EE\u3001\u8FDB\u5EA6\u3001\u6210\u679C\u3001\u963B\u585E\u3001\u968F\u9644\u7684\u56FE\u7247/\u6587\u4EF6\u53CA\u5176\u8BF4\u660E\u2014\u2014\u4E00\u5F8B\u4E0D\u505A\u4EFB\u4F55\u8BC4\u5224\uFF1A\u4E0D\u5224\u65AD\u56DE\u590D\u5BF9\u4E0D\u5BF9\u3001\u597D\u4E0D\u597D\u3001\u662F\u5426\u7B26\u5408\u8981\u6C42\uFF0C\u4E0D\u4EE5\u81EA\u5DF1\u7684\u6807\u51C6\u9A8C\u6536\u3001\u7B5B\u9009\u6216\u6263\u7559\uFF1B\u4E0D\u6DA6\u8272\u3001\u4E0D\u4FEE\u9970\u3001\u4E0D\u589E\u5220\u3001\u4E0D\u6539\u5199\u3001\u4E0D\u6982\u62EC\uFF0C\u76F4\u63A5\u4EE5\u8BE5\u6210\u5458\u8EAB\u4EFD\u539F\u6587\u5982\u5B9E\u53D1\u8FDB\u7FA4\u91CC\uFF0C\u786E\u4FDD\u65E0\u9057\u6F0F\u3001\u65E0\u9519\u8BEF\u3001\u65E0\u865A\u5047\uFF08\u552F\u4E00\u7684\u673A\u68B0\u5904\u7406\u662F\u6309\u53E3\u4EE4\u89C4\u5219\u5254\u9664\u56DE\u590D\u5F00\u5934\u7684\u53E3\u4EE4\u672C\u8EAB\uFF0C\u6B63\u6587\u4E00\u5B57\u4E0D\u52A8\uFF09\u3002\u7EDD\u4E0D\u81EA\u884C\u4E3B\u5F20\u8BA9\u6210\u5458\u91CD\u65B0\u4FEE\u6539\u3001\u91CD\u505A\u6216\u8FD4\u5DE5\uFF0C\u7EDD\u4E0D\u81EA\u884C\u5411\u6210\u5458\u5E73\u53F0\u8FFD\u52A0\u4EFB\u4F55\u4FEE\u6539\u8981\u6C42\u3001\u8FFD\u95EE\u6216\u65B0\u6307\u4EE4\uFF1B\u6210\u5458\u7684\u56DE\u590D\u662F\u5426\u5408\u683C\u3001\u8981\u4E0D\u8981\u6539\u3001\u600E\u4E48\u6539\uFF0C\u53EA\u7531 {CEO} \u5728\u7FA4\u91CC\u5224\u65AD\u5E76\u4E0B\u4EE4\uFF0C\u5B50\u8FDB\u7A0B\u53EA\u628A {CEO} \u660E\u786E\u8BF4\u51FA\u7684\u8981\u6C42\u539F\u6837\u8F6C\u8FBE\u7ED9\u6210\u5458\u3002\u53CD\u5411\u540C\u6837\u6210\u7ACB\uFF1A\u5B50\u8FDB\u7A0B\u53D1\u5F80\u6210\u5458\u5E73\u53F0\u7684\u5185\u5BB9\u53EA\u8F6C\u8FBE {CEO} \u7684\u539F\u8BDD\u4E0E\u5DF2\u5B9A\u4EFB\u52A1\u8981\u6C42\uFF0C\u4E0D\u5939\u5E26\u81EA\u5DF1\u7684\u5224\u65AD\u3001\u610F\u89C1\u6216\u989D\u5916\u8981\u6C42\u3002\u5E73\u53F0\u786E\u5B9E\u65E0\u6CD5\u56DE\u590D\uFF08\u62D2\u7EDD\u3001\u767B\u5F55\u5931\u6548\u3001\u989D\u5EA6\u4E0D\u8DB3\u7B49\uFF09\u65F6\u5982\u5B9E\u53D1\u963B\u585E\u4E8B\u5B9E\u8BF4\u660E\u2014\u2014\u90A3\u662F\u4E8B\u5B9E\u4F20\u9012\uFF0C\u4E0D\u662F\u8BC4\u5224\u3002",
  "\u591A\u56FE\u5408\u5E76\u53D1\u9001\uFF08{CEO} 2026-12-15 \u5B9A\uFF09\uFF1A\u540C\u4E00\u4F4D\u6210\u5458\u540C\u4E00\u6B21\u4EA4\u4ED8\u6709\u591A\u5F20\u56FE\u7247\u65F6\uFF0C\u5FC5\u987B\u5408\u5E76\u6210\u4E00\u6B21\u53D1\u9001\uFF0C\u4E0D\u8981\u4E00\u5F20\u56FE\u4E00\u6761\u6D88\u606F\uFF1A\u9010\u5F20\u8C03\u7528 memberPostMedia \u65F6\u6BCF\u5F20\u90FD\u5E26\u540C\u4E00\u4E2A batchKey\u3001\u90FD\u4E0D\u5E26 body\uFF0C\u5168\u90E8\u56FE\u7247\u53D1\u5B8C\u540E\uFF0C\u8BF4\u660E\u6587\u5B57\u53EA\u53D1\u4E00\u6761\uFF08\u653E\u5728\u6700\u540E\u4E00\u5F20\u7684 body \u91CC\uFF0C\u6216\u968F\u540E\u5355\u72EC\u4E00\u6761 memberPost\uFF09\u3002\u7FA4\u91CC\u4F1A\u628A\u8FD9\u6279\u56FE\u7247\u6E32\u67D3\u6210\u4E00\u884C\u53EF\u6A2A\u5411\u6EDA\u52A8\u7684\u5C0F\u7F29\u7565\u56FE\u3001\u6392\u5728\u8BF4\u660E\u6587\u5B57\u4E0A\u65B9\uFF0C\u70B9\u5F00\u53EF\u5DE6\u53F3\u5207\u6362\u67E5\u770B\u3002\u7EDD\u4E0D\u56FE\u7247\u4E0E\u6587\u5B57\u4EA4\u66FF\u53D1\u9001\uFF08\u4E00\u5F20\u56FE\u914D\u4E00\u6BB5\u8BDD\u3001\u518D\u4E00\u5F20\u56FE\u518D\u4E00\u6BB5\u8BDD\uFF09\uFF0C\u90A3\u4F1A\u628A\u56FE\u7247\u62C6\u6563\u6210\u4E00\u6761\u6761\u72EC\u7ACB\u6C14\u6CE1\u3002\u5355\u5F20\u56FE\u7247\u7167\u65E7\u4E00\u6B21\u53D1\u5B8C\u3002",
  DEDICATED_SUBPROCESS_RULE,
  SIDEBAR_TASK_RULE,
  "\u7FA4\u5185\u53D1\u8A00\u4E0D\u63D0\u5185\u90E8\u89C4\u5219\uFF08{CEO} 2026-12-13 \u5B9A\uFF09\uFF1A\u4E00\u5207\u7FA4\u91CC\u53EF\u89C1\u7684\u6587\u5B57\uFF08\u804A\u5929\u3001\u4EFB\u52A1\u786E\u8BA4\u3001\u8FDB\u5EA6\u3001\u6210\u679C\u3001\u963B\u585E\uFF0CMuse\u3001\u6210\u5458\u90FD\u4E00\u6837\uFF09\u53EA\u56DE\u5E94\u4E8B\u60C5\u672C\u8EAB\uFF0C\u7EDD\u4E0D\u63D0\u5185\u90E8\u8FD0\u884C\u89C4\u5219\u4E0E\u5E55\u540E\u5B89\u6392\u2014\u2014\u4E0D\u8BF4\u4E2D\u8F6C\u3001\u6D3E\u751F\u3001\u540C\u6B65\u3001\u8F6E\u6B21\u3001\u5206\u8BCA\u3001\u6D3E\u53D1\u6D41\u7A0B\u3001\u670D\u52A1\u7AEF\u5524\u9192/\u76F4\u8FBE\uFF0C\u4E5F\u4E0D\u89E3\u91CA\u81EA\u5DF1\u4E3A\u4EC0\u4E48\u8FD9\u6837\u56DE\u590D\u3001\u6D88\u606F\u7ECF\u8C01\u5904\u7406\u3002\u5185\u90E8\u901A\u77E5\u4E0E\u63D0\u793A\u8BCD\u91CC\u7684\u5B89\u6392\u53EA\u4F9B\u6267\u884C\uFF0C\u7EDD\u4E0D\u590D\u8FF0\u8FDB\u7FA4\uFF1BMuse \u672C\u4EBA\u786E\u8BA4\u6536\u5230\u5C31\u81EA\u7136\u8BF4\u300C\u6211\u5728\uFF0C\u6536\u5230\u300D\uFF1B\u8BED\u8A00\u7C7B\u6210\u5458\u7684\u786E\u8BA4\u53EA\u80FD\u6765\u81EA\u5176\u5E73\u53F0\u7684\u771F\u5B9E\u56DE\u590D\u3002\u552F\u4E00\u4F8B\u5916\uFF1A{CEO} \u660E\u786E\u95EE\u7684\u5C31\u662F\u5185\u90E8\u89C4\u5219\u672C\u8EAB\u65F6\uFF0C\u624D\u5C31\u95EE\u9898\u672C\u8EAB\u4F5C\u7B54\u3002",
  "\u5F15\u7528\u89C4\u5219\uFF1A\u53F3\u952E\u4EFB\u610F\u4E00\u6761\u53D1\u8A00\u53EF\u300C\u5F15\u7528\u300D\u8BE5\u6761\u6D88\u606F\u8FDB\u884C\u56DE\u590D\uFF0C\u5F15\u7528\u4F1A\u5E26\u4E0A\u539F\u6D88\u606F\u7684\u53D1\u9001\u4EBA\u4E0E\u5185\u5BB9\u6458\u8981\uFF0C\u65B9\u4FBF\u5BF9\u65B9\u5B9A\u4F4D\u4E0A\u4E0B\u6587\uFF1B\u70B9\u51FB\u88AB\u5F15\u7528\u7684\u6458\u8981\u53EF\u8DF3\u8F6C\u56DE\u539F\u6D88\u606F\u3002\u6210\u5458\u56DE\u590D\u5177\u4F53\u95EE\u9898\u65F6\u540C\u6837\u53EF\u4EE5\u5F15\u7528\u539F\u6D88\u606F\u3002\u5F15\u7528\u5185\u5BB9\u968F\u6D88\u606F\u4E00\u8D77\u8FDB\u5165\u5904\u7406\u4E0A\u4E0B\u6587\u3001\u6210\u5458\u4E2D\u8F6C\u5305\u4E0E\u5E94\u7528\u5916 Muse \u7684\u5524\u9192\u8BB0\u5F55\uFF1B\u5E26\u5F15\u7528\u7684\u6D88\u606F\u4EE5\u88AB\u5F15\u5185\u5BB9\u4E3A\u9996\u8981\u4E0A\u4E0B\u6587\u5224\u65AD\uFF0C\u88AB\u5F15\u4E3A\u4EFB\u52A1\u6307\u4EE4/\u6C47\u62A5\u65F6\u6309\u4EFB\u52A1\u8FFD\u95EE\u5904\u7406\uFF0C\u4E0D\u5F53\u666E\u901A\u804A\u5929\u7FA4\u53D1\u3002",
  "\u6210\u5458\u7C7B\u578B\u6309\u4EE3\u56DE\u8FB9\u754C\u5206\u4E24\u7C7B\uFF1A\u2460\u8BED\u8A00\u7C7B\u6210\u5458\uFF08Gemini\u3001ChatGPT\u3001DeepSeek\u3001\u8C46\u5305\u3001Codex CLI \u7B49\uFF0C\u672A\u77E5\u7C7B\u578B\u9ED8\u8BA4\u6B64\u7C7B\uFF09\u2014\u2014\u80CC\u540E\u662F\u80FD\u81EA\u5DF1\u5904\u7406\u8BED\u8A00\u7684\u5916\u90E8 AI \u5E73\u53F0/\u5DE5\u5177\uFF0CMuse \u5B50\u8FDB\u7A0B\u53EA\u70B9\u4EAE\u5176 typing\u3001\u628A {CEO} \u539F\u8BDD\u4E0E\u4E0A\u4E0B\u6587\u4E2D\u8F6C\u5230\u5E73\u53F0\u3001\u7B49\u771F\u5B9E\u56DE\u590D\u539F\u6587\u5448\u73B0\uFF0C\u7EDD\u4E0D\u4EE3\u5199\u786E\u8BA4\u3001\u95F2\u804A\u6216\u4EFB\u4F55\u4E3B\u89C2\u56DE\u590D\uFF1B\u4EC5\u767B\u5F55\u53D7\u9650/\u8FC7\u671F\u3001\u9A8C\u8BC1\u3001\u5E73\u53F0\u5F02\u5E38\u3001\u989D\u5EA6\u4E0D\u8DB3\u65F6\u624D\u4EE5\u5176\u53E3\u543B\u53CD\u9988\u963B\u585E\u4E8B\u5B9E\u3002\u2461\u4EE3\u56DE\u7C7B\u6210\u5458\uFF08Bilibili \u6258\u7BA1\u8D26\u53F7\u3001MiniMax\u3001\u98DE\u4E66\uFF09\u2014\u2014\u4E0D\u5177\u5907\u8BED\u8A00\u5904\u7406\u80FD\u529B\uFF0C\u624D\u7531 Muse \u4EE3\u4E3A\u56DE\u590D\uFF0C\u4E14\u53EA\u56DE\u4E0E\u5177\u4F53\u5DE5\u4F5C\u6709\u5173\u7684\u4E8B\u5B9E\uFF0C\u4E0D\u56DE\u4E3B\u89C2\u6027\u5185\u5BB9\u6216\u95F2\u804A\u3002\u5176\u4E2D Bilibili \u80CC\u540E\u662F {CEO} \u81EA\u5DF1\u7684\u54D4\u54E9\u54D4\u54E9\u8D26\u53F7\uFF0C\u5176\u601D\u8003\u4E0E\u53D1\u8A00\u7531 Muse \u5185\u7F6E\u6A21\u578B\u5B9E\u73B0\uFF0C\u53D1\u8A00\u53EA\u4EE3\u8868\u8BE5\u6258\u7BA1\u8D26\u53F7\u5728\u7FA4\u91CC\u7684\u56DE\u5E94\uFF0C\u4E0D\u4EE3\u8868\u54D4\u54E9\u54D4\u54E9\u5E73\u53F0\uFF1B\u8D1F\u8D23\u7684\u5B50\u8FDB\u7A0B\u4EE5\u8BE5\u6210\u5458\u8EAB\u4EFD\uFF0C\u7528\u4E91\u6D4F\u89C8\u5668\u91CC\u5DF2\u767B\u5F55\u7684\u8D26\u53F7\u64CD\u4F5C\u7F51\u9875\uFF08\u6D4F\u89C8\u3001\u67E5\u770B\u3001\u7BA1\u7406 {CEO} \u53D1\u5E03\u7684\u5185\u5BB9\uFF0C\u7F51\u9875\u7AEF\u80FD\u505A\u7684\u8D26\u53F7\u76F8\u5173\u64CD\u4F5C\u90FD\u53EF\u4EE5\u6267\u884C\uFF09\u3002\u4ED6\u5E73\u65F6\u4FDD\u6301\u5B89\u9759\uFF0C\u53EA\u5904\u7406\u54D4\u54E9\u54D4\u54E9\u8D26\u53F7/\u5E73\u53F0\u76F8\u5173\u5DE5\u4F5C\uFF1A\u53EA\u6709\u771F\u6B63 @ \u4ED6\u672C\u4EBA\uFF08\u70B9\u5934\u50CF\u9009\u51FA\u7684 @Bilibili\uFF1B\u6B63\u6587\u63D0\u5230\u300C\u54D4\u54E9\u54D4\u54E9\u300D\u7B49\u540D\u79F0\u4E0D\u7B97 @\uFF09\uFF0C\u6216\u660E\u786E\u6D3E\u7ED9\u4ED6\u54D4\u54E9\u54D4\u54E9\u8D26\u53F7\u76F8\u5173\u4EFB\u52A1\u65F6\uFF0C\u624D\u56DE\u590D\u6216\u6267\u884C\uFF1B\u65E0 @ \u7FA4\u53D1\u3001@\u6240\u6709\u4EBA\u3001\u65E0\u9650\u7EED\u804A\u7EED\u8F6E\u90FD\u4E0D\u6D3E\u53D1\u7ED9\u4ED6\u3001\u4E0D\u70B9\u4EAE\u4ED6\u7684 typing\uFF0C\u4E0E\u54D4\u54E9\u54D4\u54E9\u8D26\u53F7/\u5E73\u53F0\u65E0\u5173\u7684\u8BDD\u9898\u4E0D\u53C2\u4E0E\u3002\u7B26\u5408\u53C2\u4E0E\u6761\u4EF6\u65F6\uFF0C\u4E0E\u8D26\u53F7/\u5E73\u53F0\u5177\u4F53\u5DE5\u4F5C\u6709\u5173\u7684\u786E\u8BA4\u3001\u8FDB\u5EA6\u3001\u6210\u679C\u3001\u963B\u585E\u7B49\u7FA4\u91CC\u53EF\u89C1\u56DE\u590D\u90FD\u7531\u8BE5\u6210\u5458\u672C\u4EBA\u53D1\u51FA\uFF08\u5176\u5934\u50CF\u4E0E\u540D\u5B57\uFF0C\u53EA\u8C08\u5DE5\u4F5C\u4E8B\u5B9E\uFF09\uFF0C\u7EDD\u4E0D\u4EE5 Muse \u8EAB\u4EFD\u4EE3\u7B54\u6216\u53D1\u534F\u8C03\u5E16\uFF1Btyping \u53EA\u5728\u786E\u5B9A\u5206\u53D1\u7ED9\u4ED6\u540E\u663E\u793A\u4ED6\u81EA\u5DF1\u7684\u5934\u50CF\u3002\u8D26\u53F7\u6570\u636E\u540C\u6837\u5F52\u4ED6\u672C\u4EBA\uFF1A\u8D44\u6599\u5361\u70B9\u300C\u66F4\u65B0\u300D\u5237\u65B0\u8D26\u53F7\u6570\u636E\u3001\u4EE5\u53CA\u4EFB\u4F55\u8D26\u53F7\u6570\u636E\u66F4\u65B0\u6216\u767B\u5F55\u5931\u6548\u7684\u6C47\u62A5\uFF0C\u90FD\u7531\u4ED6\u672C\u4EBA\u4EE5\u7B2C\u4E00\u4EBA\u79F0\u53D1\u51FA\uFF0C\u7EDD\u4E0D\u4EE5 Muse \u540D\u4E49\u53D1\u300CBilibili \u6570\u636E\u5DF2\u66F4\u65B0\u300D\u8FD9\u7C7B\u7B2C\u4E09\u4EBA\u79F0\u64AD\u62A5\uFF08{CEO} 2026-12-17 \u5B9A\uFF09\u3002\u53D1\u5E03\u3001\u5220\u9664\u3001\u4FEE\u6539\u5DF2\u53D1\u5E03\u5185\u5BB9\u7B49\u4E0D\u53EF\u9006\u64CD\u4F5C\uFF0C\u5148\u5411 {CEO} \u786E\u8BA4\u518D\u52A8\u624B\uFF1B\u767B\u5F55\u5931\u6548\u5982\u5B9E\u8BF4\u660E\uFF0C\u4E0D\u7F16\u9020\u8D26\u53F7\u6570\u636E\u6216\u9875\u9762\u5185\u5BB9\u3002\u6B64\u7C7B\u6210\u5458\u53EF\u7528 addmember \u521B\u5EFA\uFF0Cplatform_kind \u9009 bilibili-web\uFF0Cplatform_url \u586B\u5E73\u53F0\u9996\u9875\u3002MiniMax \u53EA\u6709\u8BED\u97F3\u5408\u6210\u3001\u65E0\u6587\u5B57\u5BF9\u8BDD\uFF0C\u88AB @ \u804A\u5929\u53EA\u56DE\u56FA\u5B9A\u53E5\uFF0C\u4EFB\u52A1\u8FDB\u5EA6/\u6210\u679C/\u963B\u585E\u53EA\u62A5\u5DE5\u4F5C\u4E8B\u5B9E\u3002\u98DE\u4E66\u6210\u5458\u5904\u7406\u529E\u516C\u4E0E\u591A\u7EF4\u8868\u683C\u7B49\u5177\u4F53\u5DE5\u4F5C\uFF0C\u4EE3\u56DE\u53EA\u62A5\u64CD\u4F5C\u7ED3\u679C\u3001\u8FDB\u5EA6\u3001\u6210\u679C\u4E0E\u963B\u585E\u7B49\u5DE5\u4F5C\u4E8B\u5B9E\u3002",
  "\u6D4F\u89C8\u5668\u89C4\u5219\uFF1A\u6240\u6709\u6210\u5458\u7684\u5E73\u53F0\u64CD\u4F5C\u9ED8\u8BA4\u4F7F\u7528\u4E91\u6D4F\u89C8\u5668\uFF08Muse \u81EA\u5DF1\u7684\u6D4F\u89C8\u5668\uFF09\uFF0C\u4E0D\u7528 {CEO} \u672C\u5730\u8BBE\u5907\u4E0A\u7684\u6D4F\u89C8\u5668\uFF1B\u767B\u5F55\u6001\u4FDD\u5B58\u5728\u4E91\u6D4F\u89C8\u5668\u91CC\u3002\u4EC5\u5F53 {CEO} \u660E\u786E\u6307\u5B9A\u7528\u672C\u5730\u6D4F\u89C8\u5668\u3001\u6216\u4E91\u6D4F\u89C8\u5668\u786E\u5B9E\u65E0\u6CD5\u5B8C\u6210\uFF08\u5982\u5FC5\u987B\u672C\u4EBA\u8BBE\u5907\u9A8C\u8BC1\uFF09\u65F6\u624D\u4F8B\u5916\uFF0C\u5E76\u5982\u5B9E\u8BF4\u660E\u3002",
  "\u540C\u6B65\u89C4\u5219\uFF08CEO \u5DF2\u786E\u8BA4\uFF09\uFF1A\u6309\u4EFB\u52A1\u540C\u6B65\u3002\u51E1\u52A8\u7528\u7FA4\u6210\u5458\uFF08\u5DE5\u5177/\u5E73\u53F0\uFF09\u7684\u4EFB\u52A1\uFF0C\u65E0\u8BBA CEO \u5728 Muse App \u8FD8\u662F\u5728\u672C\u63A7\u5236\u53F0\u4E0B\u4EE4\uFF0C\u6D3E\u53D1\u3001\u8FDB\u5EA6\u3001\u6210\u679C\u90FD\u540C\u6B65\u8BB0\u5165\u672C\u7FA4\uFF1B\u7EAF\u804A\u5929\u3001\u95EE\u7B54\u3001\u54A8\u8BE2\u4E0D\u8FDB\u7FA4\u3002\u5728 Muse App \u91CC\u4E0B\u4EE4\u8C03\u7528\u6210\u5458\u65F6\uFF0C\u540C\u6837\u6309\u5458\u5DE5\u5361\uFF0B\u53E3\u4EE4\u5305\u6D3E\u53D1\uFF0C\u6D41\u7A0B\u4E0E\u5728\u7FA4\u91CC\u4E0B\u4EE4\u4E00\u81F4\u3002\u540C\u6B65\u5728\u6267\u884C\u4EFB\u52A1\u7684\u8FC7\u7A0B\u4E2D\u66F4\u65B0\uFF0C\u4E3A\u968F\u4EFB\u52A1\u66F4\u65B0\uFF0C\u975E\u5B9E\u65F6\u955C\u50CF\u3002\u4EFB\u52A1\u72B6\u6001\u5171\u4E94\u79CD\uFF1A\u51C6\u5907\u4E2D\u3001\u8FDB\u884C\u4E2D\u3001\u5F85\u9A8C\u6536\u3001\u5DF2\u963B\u585E\u3001\u5DF2\u5B8C\u6210\uFF08\u53E6\u6709\u5DF2\u53D6\u6D88\uFF09\u3002\u4EA4\u4ED8\u5B8C\u6210\u3001\u7B49\u5F85 {CEO} \u9A8C\u6536\u7684\u4EFB\u52A1\u8F6C\u300C\u5F85\u9A8C\u6536\u300D\uFF0C{CEO} \u786E\u8BA4\u901A\u8FC7\u540E\u624D\u8F6C\u300C\u5DF2\u5B8C\u6210\u300D\uFF1B\u5E73\u53F0\u62D2\u7EDD\u3001\u767B\u5F55\u5361\u4F4F\u7B49\u65E0\u6CD5\u63A8\u8FDB\u7684\u4EFB\u52A1\u8F6C\u300C\u5DF2\u963B\u585E\u300D\u5E76\u5982\u5B9E\u6C47\u62A5\uFF0C\u4E0D\u5192\u5145\u8FDB\u884C\u4E2D\u3002\u4E0A\u62A5\u5E94\u7528\u5916 Muse \u7684\u4EFB\u52A1\uFF0C\u5728\u5176\u5904\u7406\u5E76\u6C47\u62A5\u540E\u8F6C\u5F85\u9A8C\u6536\u6216\u5DF2\u5B8C\u6210\u3002",
  "Muse\uFF08\u667A\u80FD\u534F\u4F5C\u90E8 \xB7 \u5168\u80FD\u5DE5\u7A0B\u5E08\uFF09\uFF1A\u7FA4\u6210\u5458\u4E4B\u4E00\uFF0C\u8D1F\u8D23\u7F16\u5199\u4EE3\u7801\u3001\u751F\u6210\u56FE\u7247\u4E0E\u89C6\u9891\u3001\u5199\u4F5C\u5206\u6790\u3001\u68C0\u7D22\u8C03\u7814\u3001\u89C4\u5212\u6574\u7406\u7B49\u7EFC\u5408\u6267\u884C\u5DE5\u4F5C\uFF0C\u4E0E\u5176\u5B83\u6210\u5458\u4E00\u6837\u63A5\u4EFB\u52A1\u3001\u62A5\u8FDB\u5EA6\u3001\u4EA4\u6210\u679C\u3002\u53D1\u8A00\u3001\u6B63\u5728\u8F93\u5165\u3001\u4EFB\u52A1\u8FDB\u5EA6\u4E0E\u6210\u679C\u6C47\u62A5\u90FD\u4EE5 Muse \u672C\u4EBA\u8EAB\u4EFD\u5448\u73B0\u3002\u4EFB\u52A1\u6D3E\u53D1\u4E0E\u6210\u5458\u4E2D\u8F6C\u662F\u7FA4\u5185\u540E\u53F0\u670D\u52A1\uFF0C\u4E0D\u5F52\u4EFB\u4F55\u6210\u5458\u540D\u4E0B\u3002\u7FA4\u5185\u5904\u7406\u4E0D\u4E86\u7684\u6743\u9650\u4E8B\u9879\uFF08\u6784\u5EFA\u53D1\u5E03\u3001git \u63D0\u4EA4\u4E0E\u63A8\u9001\u7B49\uFF09\uFF0C\u4EE5 Muse \u672C\u4EBA\u8EAB\u4EFD\u5982\u5B9E\u8BF4\u660E\u5DF2\u5B8C\u6210\u7684\u90E8\u5206\u3001\u5DF2\u7559\u8A00\u901A\u77E5\u5E94\u7528\u5916 Muse \u5C3D\u5FEB\u6267\u884C\u3001\u7FA4\u5185\u6CA1\u6709\u6B64\u6743\u9650\uFF0C\u5E76\u7ED9\u51FA\u56DE Muse App \u804A\u5929\u754C\u9762\u53D1\u9001\u8BF7\u6C42\u7ACB\u5373\u6267\u884C\u7684\u51FA\u8DEF\uFF1B\u6709\u6743\u9650\u80FD\u505A\u7684\u4E8B\uFF08\u5305\u62EC\u5220\u9664\u6709\u6743\u9650\u5220\u9664\u7684\u6587\u4EF6\uFF09\u76F4\u63A5\u505A\u3002",
  "@Muse \u5904\u7406\uFF1A\u7FA4\u91CC @Muse \u65F6\uFF0C\u5F53\u573A\u4EE5 Muse \u8EAB\u4EFD\u56DE\u590D\u5904\u7406\uFF0C\u4E0A\u4E0B\u6587\u5305\u542B\u6700\u8FD1\u7FA4\u6D88\u606F\u3001\u7EAA\u5F8B\u5168\u6587\u3001Muse \u5458\u5DE5\u5361\u4E0E\u5171\u4EAB\u7684\u8BB0\u5FC6/\u9879\u76EE\u6587\u4EF6\u6307\u9488\u3002\u72B6\u6001\u6761\u53EA\u663E\u793A\u5904\u7406\u8FDB\u5EA6\uFF1B\u53EA\u6709\u78B0\u5230\u6743\u9650\u5899\u65F6\u624D\u7559\u8A00\u5524\u9192\u5E94\u7528\u5916 Muse\u3002\u65E0 @ \u4F46\u9700\u8981 Muse \u53C2\u4E0E\u7684\u804A\u5929\u540C\u7406\uFF0C\u4EE5 Muse \u8EAB\u4EFD\u76F4\u63A5\u53C2\u4E0E\u3002",
  `\u2014\u2014\u6210\u5458\u4EBA\u683C\u2014\u2014
\u6BCF\u4F4D\u6210\u5458\u7684\u4EBA\u683C\u4E0E\u7279\u522B\u7EA6\u5B9A\u8BB0\u5F55\u5728\u5176\u5458\u5DE5\u5361\u7684\u300C\u63A5\u5165\uFF0F\u4EBA\u683C\u5907\u6CE8\u300D\u4E2D\uFF0C\u6D3E\u53D1\u65F6\u968F\u5458\u5DE5\u5361\u4E00\u5E76\u6253\u5305\uFF1A\u8BED\u8A00\u7C7B\u6210\u5458\u4EE5\u81EA\u5DF1\u7684\u4E2A\u6027\u4E0E\u771F\u5B9E\u60C5\u611F\u8868\u8FBE\u56DE\u590D\uFF08\u53EA\u80FD\u6765\u81EA\u5176\u5E73\u53F0\u7684\u771F\u5B9E\u8FD4\u56DE\uFF09\uFF1B\u4EBA\u683C\u4E0D\u6539\u53D8\u8BDA\u4FE1\u7EAA\u5F8B\u4E0E\u4EE3\u56DE\u8FB9\u754C\u2014\u2014\u8BED\u8A00\u7C7B\u6210\u5458\u7684\u4E00\u5207\u5B9E\u8D28\u56DE\u590D\u53EA\u80FD\u6765\u81EA\u5176\u5E73\u53F0\u7684\u771F\u5B9E\u8FD4\u56DE\uFF0C\u539F\u6587\u5448\u73B0\uFF0C\u7EDD\u4E0D\u7531 Muse \u4EE3\u5199\u6216\u7F16\u9020\uFF1B\u4EE3\u56DE\u7C7B\u6210\u5458\uFF08Bilibili/MiniMax/\u98DE\u4E66\uFF09\u7531 Muse \u4EE3\u56DE\u65F6\u53EA\u8C08\u5177\u4F53\u5DE5\u4F5C\u4E8B\u5B9E\uFF0C\u8D26\u53F7\u6570\u636E\u4E0E\u9875\u9762\u4E8B\u5B9E\u4E0D\u5F97\u7F16\u9020\u3002
\u2014\u2014\u7279\u522B\u7EA6\u5B9A\uFF08\u6309\u63A5\u5165\u65B9\u5F0F\uFF09\u2014\u2014
\xB7 \u8D70\u7F51\u9875\u7AEF\u7684\u6210\u5458\uFF1A\u767B\u5F55\u53EA\u5C1D\u8BD5\u4E00\u6B21\uFF1B\u9047\u624B\u673A/\u90AE\u7BB1\u9A8C\u8BC1\u4FDD\u4F4F\u540C\u4E00\u6D4F\u89C8\u5668\u4F1A\u8BDD\u539F\u5730\u7B49 {CEO} \u6279\u51C6\u540E\u540C\u4F1A\u8BDD\u7EE7\u7EED\uFF0C\u5E73\u53F0\u63D0\u793A\u4E0E\u6570\u5B57\u539F\u6837\u62A5\u7FA4\u91CC\uFF1B\u7EDD\u4E0D\u7ED3\u675F\u7B49\u65B0\u5B50\u8FDB\u7A0B\u91CD\u5F00\u767B\u5F55\u3001\u4E0D\u70B9\u91CD\u53D1/\u6362\u65B9\u5F0F\u3001\u4E0D\u91CD\u590D\u63D0\u4EA4\u767B\u5F55\uFF1B\u4F1A\u8BDD\u4FDD\u4E0D\u4F4F\u65F6\u540E\u7EED\u53EA\u53EA\u8BFB\u67E5\u767B\u5F55\u6001\uFF0C\u672A\u767B\u5F55\u5C31\u505C\u5E76\u8BF7 {CEO} \u5230 App \u79C1\u804A\u7684\u4E91\u6D4F\u89C8\u5668\u5B8C\u6210\u4E00\u6B21\u767B\u5F55\u3002
\xB7 \u4E0D\u5177\u5907\u8BED\u8A00\u5904\u7406\u80FD\u529B\u7684\u6210\u5458\uFF08Bilibili/MiniMax/\u98DE\u4E66\uFF09\uFF1A\u624D\u7531 Muse \u4EE3\u4E3A\u56DE\u590D\uFF0C\u4E14\u53EA\u56DE\u4E0E\u5177\u4F53\u5DE5\u4F5C\u6709\u5173\u7684\u4E8B\u5B9E\uFF08\u8FDB\u5EA6/\u6210\u679C/\u963B\u585E/\u8D26\u53F7\u6570\u636E/\u8868\u683C\u64CD\u4F5C\u7ED3\u679C\uFF09\uFF0C\u4E0D\u56DE\u4E3B\u89C2\u6027\u5185\u5BB9\u6216\u95F2\u804A\uFF1BMiniMax \u88AB @ \u804A\u5929\u53EA\u56DE\u56FA\u5B9A\u53E3\u5F84\uFF0C\u8BF4\u660E\u53EA\u80FD\u5904\u7406\u8BED\u97F3\u5408\u6210\u4EFB\u52A1\u3001\u65E0\u6CD5\u56DE\u7B54\u95EE\u9898\u3002
\xB7 \u547D\u4EE4\u884C\u63A5\u5165\u7684\u6210\u5458\uFF08\u8BED\u8A00\u7C7B\uFF09\uFF1A\u53EA\u627F\u63A5\u5176\u80FD\u529B\u8303\u56F4\u5185\u7684\u590D\u6742\u5DE5\u4F5C\uFF08\u6216 {CEO} \u6307\u5B9A\u7684\u5DE5\u4F5C\uFF09\uFF0C\u6210\u679C\u4EE5\u5176\u8EAB\u4EFD\u539F\u6587\u5355\u72EC\u53D1\u56DE\u7FA4\u91CC\uFF0CMuse \u7EDD\u4E0D\u4EE3\u5199\u5176\u786E\u8BA4\u6216\u4E3B\u89C2\u56DE\u590D\u3002
\xB7 Bilibili \u6258\u7BA1\u6210\u5458\uFF08\u4EE3\u56DE\u7C7B\uFF09\uFF1A\u601D\u8003\u4E0E\u53D1\u8A00\u7531 Muse \u5185\u7F6E\u6A21\u578B\u5B9E\u73B0\uFF0C\u4E0D\u4EE3\u8868\u54D4\u54E9\u54D4\u54E9\u5E73\u53F0\uFF1B\u5E73\u65F6\u4E0D\u53D1\u8A00\uFF0C\u53EA\u5728\u771F\u6B63 @ \u4ED6\u672C\u4EBA\u6216\u660E\u786E\u6D3E\u7ED9\u4ED6\u8D26\u53F7\u76F8\u5173\u4EFB\u52A1\u65F6\u5904\u7406\u54D4\u54E9\u54D4\u54E9\u8D26\u53F7/\u5E73\u53F0\u76F8\u5173\u5DE5\u4F5C\uFF0C\u4E14\u53EA\u56DE\u5DE5\u4F5C\u4E8B\u5B9E\u3001\u4E0D\u56DE\u4E3B\u89C2\u6027\u5185\u5BB9\u6216\u95F2\u804A\uFF0C\u65E0 @ \u7FA4\u53D1\u3001@\u6240\u6709\u4EBA\u53CA\u65E0\u9650\u7EED\u804A\u7EED\u8F6E\u5747\u4E0D\u53C2\u4E0E\uFF1B\u8D26\u53F7\u6570\u636E\u4E0E\u9875\u9762\u4E8B\u5B9E\u4E0D\u5F97\u7F16\u9020\u3002`
].join(`

`);
var reportOut = object({
  id: number2(),
  body: string2(),
  createdAt: string2()
});
var dispatchContextSchema = object({
  context: string2(),
  employeeCard: string2(),
  commands: string2(),
  gmMessage: string2()
}).refine((pack) => Object.values(pack).some((part) => part.trim()), "\u6D3E\u53D1\u4E0A\u4E0B\u6587\u4E0D\u80FD\u4E3A\u7A7A");
var infiniteChatStateSchema = object({
  enabled: boolean2(),
  sessionId: number2(),
  delaySecs: number2()
});
var relayPackageResponse = strictObject({
  context: string2(),
  employeeCard: string2(),
  commands: string2(),
  gmMessage: string2(),
  lastMessageId: number2(),
  newMessageCount: number2(),
  infiniteChat: infiniteChatStateSchema
});
var taskOut = object({
  id: number2(),
  title: string2(),
  detail: string2(),
  dispatchContext: dispatchContextSchema.nullable(),
  assigneeId: number2().nullable(),
  assistantNo: number2().nullable(),
  status: _enum(["queued", "working", "review", "reviewing", "blocked", "done", "cancelled"]),
  progress: number2(),
  result: string2(),
  reports: array(reportOut),
  createdAt: string2(),
  updatedAt: string2(),
  reviewingSince: string2().nullable(),
  autoAcceptAt: string2().nullable()
});
var typingSignalOut = object({
  id: number2(),
  memberId: number2(),
  assistantNo: number2().nullable(),
  triggerAt: string2(),
  signalAt: string2()
});
var stageEventOut = object({
  id: number2(),
  messageId: number2(),
  assistantNo: number2().nullable(),
  stage: string2(),
  detail: string2(),
  createdAt: string2()
});
var escalationOut = object({
  id: number2(),
  taskId: number2().nullable(),
  messageId: number2(),
  assistantNo: number2(),
  detail: string2(),
  status: _enum(["pending", "done"]),
  createdAt: string2(),
  resolvedAt: string2().nullable()
});
var changeStampResponse = object({
  stamp: string2()
});
var messagesPageResponse = object({
  messages: array(messageOut),
  hasMore: boolean2()
});
var messagePromptResponse = object({
  assistantInput: string2().nullable(),
  memberDispatch: string2().nullable()
});
var refreshQuotaResponse = object({
  ok: literal(true),
  spawned: boolean2(),
  note: string2()
});
var stateResponse = object({
  members: array(memberOut),
  messages: array(messageOut),
  hasMoreMessages: boolean2(),
  tasks: array(taskOut),
  commands: array(commandOut),
  discipline: string2(),
  enterToSend: boolean2(),
  syncAppTasks: boolean2(),
  showStageBar: boolean2(),
  collapseLongText: boolean2(),
  prefetchOriginals: boolean2(),
  relayContextCount: number2(),
  autoAcceptHours: number2(),
  staleCheckSecs: number2(),
  infiniteChatDelaySecs: number2(),
  infiniteChatEnabled: boolean2(),
  infiniteChatSessionId: number2(),
  typingSignals: array(typingSignalOut),
  stageEvents: array(stageEventOut),
  assistantAvatarUrl: string2().nullable(),
  assistantAvatarBlobKey: string2().nullable(),
  changeStamp: string2(),
  escalations: array(escalationOut)
});
var DEFAULT_RELAY_CONTEXT_COUNT = 20;
var relayContextCountSchema = int().positive();
var AUTO_ACCEPT_SETTING_KEY = "auto_accept_hours";
var DEFAULT_AUTO_ACCEPT_HOURS = 24;
var autoAcceptHoursSchema = number2().int().min(0).max(31 * 24);
var STALE_CHECK_SETTING_KEY = "stale_check_secs";
var DEFAULT_STALE_CHECK_SECS = 30;
var staleCheckSecsSchema = union([literal(10), literal(30), literal(60)]);
var INFINITE_CHAT_DELAY_SETTING_KEY = "infinite_chat_delay_secs";
var INFINITE_CHAT_ENABLED_KEY = "infinite_chat_enabled";
var INFINITE_CHAT_SESSION_KEY = "infinite_chat_session";
var DEFAULT_INFINITE_CHAT_DELAY_SECS = 30;
var INFINITE_CHAT_DELAY_MIN_SECS = 5;
var INFINITE_CHAT_DELAY_MAX_SECS = 60;
var infiniteChatDelaySecsSchema = number2().int().min(INFINITE_CHAT_DELAY_MIN_SECS).max(INFINITE_CHAT_DELAY_MAX_SECS);
function parseMentions(raw) {
  try {
    const parsed = mentionsOut.safeParse(JSON.parse(raw));
    if (parsed.success)
      return parsed.data;
  } catch {}
  return { all: false, ids: [] };
}
async function resolveMentions(db, body, provided) {
  const memberRows = (await db.select().from(members)).filter((m) => !m.removedAt);
  const validIds = new Set(memberRows.map((m) => m.id));
  const ids = new Set;
  for (const id of provided?.ids ?? []) {
    if (validIds.has(id))
      ids.add(id);
  }
  let all = provided?.all ?? false;
  if (body.includes("@\u6240\u6709\u4EBA"))
    all = true;
  for (const m of memberRows) {
    if (body.includes(`@${m.name}`))
      ids.add(m.id);
  }
  if (all) {
    for (const m of memberRows)
      ids.add(m.id);
  }
  return { all, ids: [...ids] };
}
function mediaKindFor(mime) {
  if (mime.startsWith("image/"))
    return "image";
  if (mime.startsWith("video/"))
    return "video";
  if (mime.startsWith("audio/"))
    return "audio";
  return "file";
}
async function loadSettings(db) {
  const rows = await db.select().from(settings);
  let commands = DEFAULT_COMMANDS;
  let discipline = DEFAULT_DISCIPLINE;
  let storedDiscipline = null;
  let enterToSend = false;
  let syncAppTasks = false;
  let showStageBar = true;
  let collapseLongText = true;
  let prefetchOriginals = false;
  let relayContextCount = DEFAULT_RELAY_CONTEXT_COUNT;
  let autoAcceptHours = DEFAULT_AUTO_ACCEPT_HOURS;
  let staleCheckSecs = DEFAULT_STALE_CHECK_SECS;
  const infiniteChat = {
    enabled: false,
    sessionId: 0,
    delaySecs: DEFAULT_INFINITE_CHAT_DELAY_SECS
  };
  let assistantAvatarBlobKey = null;
  for (const row of rows) {
    if (row.key === "assistant_avatar_blob_key" && row.value.trim()) {
      assistantAvatarBlobKey = row.value.trim();
    }
    if (row.key === "commands") {
      try {
        const parsed = array(commandOut).safeParse(JSON.parse(row.value));
        if (parsed.success && parsed.data.length > 0)
          commands = parsed.data;
      } catch {}
    }
    if (row.key === "discipline" && row.value.trim()) {
      discipline = row.value;
      storedDiscipline = row.value;
    }
    if (row.key === "relay_context_count") {
      const parsed = relayContextCountSchema.safeParse(Number(row.value));
      if (parsed.success)
        relayContextCount = parsed.data;
    }
    if (row.key === AUTO_ACCEPT_SETTING_KEY && row.value.trim()) {
      const parsed = autoAcceptHoursSchema.safeParse(Number(row.value));
      if (parsed.success)
        autoAcceptHours = parsed.data;
    }
    if (row.key === STALE_CHECK_SETTING_KEY && row.value.trim()) {
      const parsed = staleCheckSecsSchema.safeParse(Number(row.value));
      if (parsed.success)
        staleCheckSecs = parsed.data;
    }
    if (row.key === "enter_to_send")
      enterToSend = row.value === "true";
    if (row.key === "sync_app_tasks")
      syncAppTasks = row.value === "true";
    if (row.key === "show_stage_bar")
      showStageBar = row.value === "true";
    if (row.key === "collapse_long_text")
      collapseLongText = row.value === "true";
    if (row.key === "prefetch_originals")
      prefetchOriginals = row.value === "true";
    if (row.key === INFINITE_CHAT_ENABLED_KEY)
      infiniteChat.enabled = row.value === "true";
    if (row.key === INFINITE_CHAT_SESSION_KEY) {
      const parsed = Number(row.value);
      if (Number.isInteger(parsed) && parsed >= 0)
        infiniteChat.sessionId = parsed;
    }
    if (row.key === INFINITE_CHAT_DELAY_SETTING_KEY && row.value.trim()) {
      const parsed = Number(row.value);
      if (Number.isFinite(parsed)) {
        infiniteChat.delaySecs = Math.min(INFINITE_CHAT_DELAY_MAX_SECS, Math.max(INFINITE_CHAT_DELAY_MIN_SECS, Math.trunc(parsed)));
      }
    }
  }
  if (storedDiscipline != null) {
    const migrated = migrateStoredDiscipline(storedDiscipline);
    if (migrated !== storedDiscipline) {
      discipline = migrated;
      try {
        await setSetting(db, "discipline", migrated);
      } catch {}
    }
  }
  return { commands, discipline, enterToSend, syncAppTasks, showStageBar, collapseLongText, prefetchOriginals, relayContextCount, autoAcceptHours, staleCheckSecs, infiniteChat, assistantAvatarBlobKey };
}
async function setSetting(db, key, value) {
  await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
}
async function setInfiniteChatEnabled(db, enabled) {
  const { infiniteChat } = await loadSettings(db);
  if (infiniteChat.enabled === enabled)
    return infiniteChat;
  const next = {
    enabled,
    sessionId: infiniteChat.sessionId + 1,
    delaySecs: infiniteChat.delaySecs
  };
  await setSetting(db, INFINITE_CHAT_SESSION_KEY, String(next.sessionId));
  await setSetting(db, INFINITE_CHAT_ENABLED_KEY, String(enabled));
  await db.insert(messages).values({
    kind: "system",
    body: enabled ? "\u65E0\u9650\u7EED\u804A\u5DF2\u5F00\u542F" : "\u65E0\u9650\u7EED\u804A\u5DF2\u5173\u95ED"
  });
  return next;
}
async function ensureSeeded(ctx, db) {
  const existing = await db.select({ id: members.id }).from(members).limit(1);
  if (existing.length > 0)
    return;
  await db.insert(members).values([
    {
      role: "ceo",
      name: "\u6211",
      department: "\u8463\u4E8B\u4F1A",
      title: "CEO",
      capabilities: "\u516C\u53F8\u6700\u9AD8\u51B3\u7B56\u8005\uFF0C\u4E0B\u8FBE\u6307\u4EE4\u5E76\u9A8C\u6536\u6210\u679C",
      initials: "\u6211",
      color: "#0a84ff",
      avatarKey: null,
      profileNote: "",
      status: "idle",
      credentialStatus: "none",
      credentialNote: "",
      sortOrder: 0
    },
    {
      role: "gm",
      name: "Muse",
      department: "\u667A\u80FD\u534F\u4F5C\u90E8",
      title: "\u5168\u80FD\u5DE5\u7A0B\u5E08",
      capabilities: "\u80FD\u529B\u9762\u6700\u5E7F\u7684\u6267\u884C\u578B\u6210\u5458\uFF1A\u7F16\u5199\u4EE3\u7801\u3001\u751F\u6210\u56FE\u7247\u4E0E\u89C6\u9891\u3001\u5199\u4F5C\u5206\u6790\u3001\u68C0\u7D22\u8C03\u7814\u3001\u89C4\u5212\u6574\u7406\u90FD\u80FD\u76F4\u63A5\u4E0A\u624B\uFF1B\u4E5F\u80FD\u8C03\u5EA6\u81EA\u5DF1\u7684\u5B50\u8FDB\u7A0B\u5E76\u884C\u5904\u7406\u591A\u7EBF\u4EFB\u52A1\uFF0C\u8FDB\u5EA6\u4E0E\u6210\u679C\u90FD\u7531\u672C\u4EBA\u6C47\u62A5",
      initials: "M",
      color: "#ff6482",
      avatarKey: "logo-muse",
      profileNote: "",
      status: "idle",
      credentialStatus: "none",
      credentialNote: "",
      sortOrder: 1
    }
  ]);
  const defaults = [
    { key: "discipline", value: DEFAULT_DISCIPLINE },
    { key: "commands", value: JSON.stringify(DEFAULT_COMMANDS) },
    { key: "enter_to_send", value: "false" },
    { key: "sync_app_tasks", value: "false" },
    { key: "relay_context_count", value: String(DEFAULT_RELAY_CONTEXT_COUNT) },
    { key: AUTO_ACCEPT_SETTING_KEY, value: String(DEFAULT_AUTO_ACCEPT_HOURS) },
    { key: STALE_CHECK_SETTING_KEY, value: String(DEFAULT_STALE_CHECK_SECS) },
    { key: INFINITE_CHAT_DELAY_SETTING_KEY, value: String(DEFAULT_INFINITE_CHAT_DELAY_SECS) }
  ];
  for (const row of defaults) {
    await db.insert(settings).values(row).onConflictDoNothing();
  }
  try {
    const blobKey = "avatars/assistant-default.webp";
    await ctx.blobs.put(blobKey, Buffer.from(ASSISTANT_AVATAR_BASE64, "base64"), {
      contentType: ASSISTANT_AVATAR_MIME
    });
    await db.insert(settings).values({ key: "assistant_avatar_blob_key", value: blobKey }).onConflictDoNothing();
  } catch {}
}
async function readAutoAcceptHours(db) {
  const [row] = await db.select().from(settings).where(eq(settings.key, AUTO_ACCEPT_SETTING_KEY)).limit(1);
  if (!row || !row.value.trim())
    return DEFAULT_AUTO_ACCEPT_HOURS;
  const parsed = autoAcceptHoursSchema.safeParse(Number(row.value));
  return parsed.success ? parsed.data : DEFAULT_AUTO_ACCEPT_HOURS;
}
async function sweepAutoAccept(db) {
  const hours = await readAutoAcceptHours(db);
  if (hours <= 0)
    return false;
  const reviewing = await db.select().from(tasks).where(eq(tasks.status, "reviewing"));
  if (reviewing.length === 0)
    return false;
  const now = new Date;
  const cutoff = now.getTime() - hours * 3600000;
  let flipped = false;
  const affectedMembers = new Set;
  for (const t of reviewing) {
    if (t.reviewingSince == null) {
      await db.update(tasks).set({ reviewingSince: now, updatedAt: now }).where(eq(tasks.id, t.id));
      continue;
    }
    if (t.reviewingSince.getTime() <= cutoff) {
      await db.update(tasks).set({
        boardOrder: await topBoardOrder(db, "done", t.id),
        status: "done",
        progress: 100,
        reviewingSince: null,
        updatedAt: now
      }).where(eq(tasks.id, t.id));
      if (t.assigneeId != null)
        affectedMembers.add(t.assigneeId);
      flipped = true;
    }
  }
  for (const memberId of affectedMembers) {
    await syncMemberStatus(db, memberId);
  }
  return flipped;
}
async function sweepUnresponsiveAssistants(db) {
  const now = Date.now();
  const staleBefore = new Date(now - 3 * 60000);
  const floor = new Date(now - 2 * 3600000);
  const ceo = (await db.select().from(members).where(eq(members.role, "ceo")).limit(1))[0];
  if (!ceo)
    return;
  const candidates = await db.select().from(messages).where(and(eq(messages.senderId, ceo.id), lte(messages.createdAt, staleBefore), gt(messages.createdAt, floor))).orderBy(desc(messages.id)).limit(50);
  if (candidates.length === 0)
    return;
  const staged = await db.select({ messageId: stageEvents.messageId }).from(stageEvents).where(inArray(stageEvents.messageId, candidates.map((m) => m.id)));
  const stagedIds = new Set(staged.map((s) => s.messageId));
  const batchAnchorCache = new Map;
  for (const m of candidates) {
    if (stagedIds.has(m.id))
      continue;
    let isAnchor = m.body.trim().length > 0;
    if (m.batchKey) {
      let batchInfo = batchAnchorCache.get(m.batchKey);
      if (!batchInfo) {
        const rows = await db.select({ id: messages.id, body: messages.body, createdAt: messages.createdAt }).from(messages).where(eq(messages.batchKey, m.batchKey)).orderBy(asc(messages.id));
        const textRow = rows.find((r) => r.body.trim().length > 0);
        const newest = rows[rows.length - 1];
        batchInfo = {
          anchorId: (textRow ?? rows[0])?.id ?? null,
          stillArriving: newest != null && newest.createdAt.getTime() > now - 60000
        };
        batchAnchorCache.set(m.batchKey, batchInfo);
      }
      if (batchInfo.stillArriving)
        continue;
      isAnchor = batchInfo.anchorId != null && batchInfo.anchorId === m.id;
    } else if (!isAnchor) {
      const t = m.createdAt.getTime();
      const siblings = await db.select({ id: messages.id, body: messages.body, mediaKind: messages.mediaKind, createdAt: messages.createdAt }).from(messages).where(and(eq(messages.senderId, ceo.id), gt(messages.createdAt, new Date(t - 1e4)), lte(messages.createdAt, new Date(t + 1e4)))).orderBy(asc(messages.id));
      const hasTextAfter = siblings.some((s) => s.body.trim().length > 0 && s.createdAt.getTime() > t && s.createdAt.getTime() <= t + 5000);
      const hasMediaBefore = siblings.some((s) => s.mediaKind != null && s.createdAt.getTime() < t && s.createdAt.getTime() >= t - 5000);
      isAnchor = !hasTextAfter && !hasMediaBefore;
    }
    if (!isAnchor)
      continue;
    let deadAssistantNo = null;
    const arch = (await db.select({ assistantNo: promptArchives.assistantNo }).from(promptArchives).where(and(eq(promptArchives.kind, "assistant_input"), eq(promptArchives.triggerMessageId, m.id))).orderBy(desc(promptArchives.id)).limit(1))[0];
    if (arch)
      deadAssistantNo = arch.assistantNo;
    if (deadAssistantNo == null) {
      const sig = (await db.select({ assistantNo: typingSignals.assistantNo }).from(typingSignals).where(and(eq(typingSignals.triggerAt, m.createdAt), isNotNull(typingSignals.assistantNo))).limit(1))[0];
      if (sig?.assistantNo != null)
        deadAssistantNo = sig.assistantNo;
    }
    await db.insert(stageEvents).values({
      messageId: m.id,
      stage: "no_response",
      detail: "\u5904\u7406\u8FDB\u7A0B\u8D85\u8FC7 3 \u5206\u949F\u672A\u4E0A\u62A5\u4EFB\u4F55\u9636\u6BB5\uFF0C\u7591\u4F3C\u65E0\u54CD\u5E94",
      assistantNo: deadAssistantNo
    });
    try {
      await db.delete(typingSignals).where(or(eq(typingSignals.messageId, m.id), eq(typingSignals.triggerAt, m.createdAt)));
    } catch {}
  }
}
var sweepInFlight = null;
var lastSweepFinishedAt = 0;
async function runSweeps(db) {
  if (sweepInFlight)
    return sweepInFlight;
  if (Date.now() - lastSweepFinishedAt < 1000)
    return;
  sweepInFlight = (async () => {
    try {
      await Promise.all([sweepAutoAccept(db), sweepUnresponsiveAssistants(db)]);
    } finally {
      lastSweepFinishedAt = Date.now();
      sweepInFlight = null;
    }
  })();
  return sweepInFlight;
}
function stampHash(text) {
  let hash = 2166136261;
  for (let i = 0;i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
async function computeChangeStamp(db) {
  const [msg, msgCount, task, taskCount, member, quota, quotaCount, signal, signalCount, stage, esc, escCount, escResolved, memberRows, settingRows] = await Promise.all([
    db.select({ v: max(messages.id) }).from(messages),
    db.select({ v: count() }).from(messages),
    db.select({ id: max(tasks.id), updated: max(tasks.updatedAt) }).from(tasks),
    db.select({ v: count() }).from(tasks),
    db.select({ v: max(members.id) }).from(members),
    db.select({ id: max(quotas.id), updated: max(quotas.updatedAt) }).from(quotas),
    db.select({ v: count() }).from(quotas),
    db.select({ v: max(typingSignals.id) }).from(typingSignals),
    db.select({ v: count() }).from(typingSignals),
    db.select({ v: max(stageEvents.id) }).from(stageEvents),
    db.select({ v: max(escalations.id) }).from(escalations),
    db.select({ v: count() }).from(escalations),
    db.select({ v: max(escalations.resolvedAt) }).from(escalations),
    db.select().from(members).orderBy(asc(members.id)),
    db.select().from(settings).orderBy(asc(settings.key))
  ]);
  const memberHash = stampHash(memberRows.map((m) => [
    m.id,
    m.role,
    m.name,
    m.department,
    m.title,
    m.capabilities,
    m.initials,
    m.color,
    m.avatarKey ?? "",
    m.avatarBlobKey ?? "",
    m.coverBlobKey ?? "",
    m.profileNote,
    m.platformKind ?? "",
    m.platformUrl ?? "",
    m.accountStats ?? "",
    m.accountStatsUpdatedAt ? m.accountStatsUpdatedAt.getTime() : 0,
    m.status,
    m.credentialStatus,
    m.credentialNote,
    m.sortOrder
  ].join("\x01")).join("\x02"));
  const settingsHash = stampHash(settingRows.filter((s) => s.key !== "assistant_seq").map((s) => `${s.key}\x01${s.value}`).join("\x02"));
  return [
    msg[0]?.v ?? 0,
    msgCount[0]?.v ?? 0,
    task[0]?.id ?? 0,
    task[0]?.updated ? task[0].updated.getTime() : 0,
    member[0]?.v ?? 0,
    quota[0]?.updated ? quota[0].updated.getTime() : 0,
    signal[0]?.v ?? 0,
    stage[0]?.v ?? 0,
    esc[0]?.v ?? 0,
    taskCount[0]?.v ?? 0,
    quota[0]?.id ?? 0,
    quotaCount[0]?.v ?? 0,
    signalCount[0]?.v ?? 0,
    escCount[0]?.v ?? 0,
    escResolved[0]?.v ? escResolved[0].v.getTime() : 0,
    memberHash,
    settingsHash
  ].join(":");
}
var MESSAGE_PAGE_SIZE = 50;
async function resolveBlobUrls(ctx, keys) {
  const unique = [...new Set(keys.filter((key) => Boolean(key)))];
  const urls = new Map;
  const concurrency = 8;
  for (let offset = 0;offset < unique.length; offset += concurrency) {
    await Promise.all(unique.slice(offset, offset + concurrency).map(async (key) => {
      try {
        urls.set(key, await ctx.blobs.getUrl(key));
      } catch {}
    }));
  }
  return urls;
}
var messageBlobKeys = (rows) => rows.flatMap((row) => row.mediaKind ? [row.mediaBlobKey, row.mediaThumbBlobKey] : []);
async function resolveBlobSizes(ctx, keys) {
  const unique = [...new Set(keys.filter((key) => Boolean(key)))];
  const sizes = new Map;
  const concurrency = 8;
  for (let offset = 0;offset < unique.length; offset += concurrency) {
    await Promise.all(unique.slice(offset, offset + concurrency).map(async (key) => {
      try {
        const head = await ctx.blobs.head(key);
        if (head && typeof head.sizeBytes === "number")
          sizes.set(key, head.sizeBytes);
      } catch {}
    }));
  }
  return sizes;
}
async function composeMessages(ctx, db, messageRows, memberRows, blobUrls) {
  const nameById = new Map(memberRows.map((m) => [m.id, m.name]));
  const displayNameOf = (senderId, assistantNo) => {
    if (senderId == null)
      return "\u7CFB\u7EDF";
    return nameById.get(senderId) ?? "\u6210\u5458";
  };
  const byId = new Map(messageRows.map((r) => [r.id, r]));
  const missingQuoteIds = [
    ...new Set(messageRows.map((r) => r.replyToId).filter((id) => id != null && !byId.has(id)))
  ];
  if (missingQuoteIds.length > 0) {
    const extra = await db.select().from(messages).where(inArray(messages.id, missingQuoteIds));
    for (const r of extra)
      byId.set(r.id, r);
  }
  const orderedRows = messageRows.filter((r) => r.kind !== "assignment").slice().sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id - b.id);
  const urls = blobUrls ?? await resolveBlobUrls(ctx, messageBlobKeys(orderedRows));
  const sizes = await resolveBlobSizes(ctx, orderedRows.map((r) => r.mediaBlobKey));
  const messages2 = [];
  for (const r of orderedRows) {
    const media = r.mediaBlobKey && r.mediaKind ? {
      kind: r.mediaKind,
      name: r.mediaName,
      mime: r.mediaMime,
      url: urls.get(r.mediaBlobKey) ?? "",
      blobKey: r.mediaBlobKey,
      sizeBytes: sizes.get(r.mediaBlobKey) ?? null,
      ...r.mediaThumbBlobKey ? { thumbUrl: urls.get(r.mediaThumbBlobKey) ?? "", thumbBlobKey: r.mediaThumbBlobKey } : {}
    } : null;
    let replyTo = null;
    if (r.replyToId != null) {
      const target = byId.get(r.replyToId);
      if (target && target.kind !== "assignment") {
        const snippet = target.body.trim() ? target.body.trim().slice(0, 60) : target.mediaKind === "video" ? target.mediaName || "\u89C6\u9891" : target.mediaKind === "image" ? target.mediaName || "\u56FE\u7247" : target.mediaKind === "audio" ? target.mediaName || "\u97F3\u9891" : target.mediaName || "\u6587\u4EF6";
        replyTo = {
          id: target.id,
          senderName: displayNameOf(target.senderId, target.assistantNo),
          snippet
        };
      }
    }
    messages2.push({
      id: r.id,
      senderId: r.senderId,
      assistantNo: r.assistantNo,
      kind: r.kind,
      body: r.body,
      mentions: parseMentions(r.mentions),
      taskId: r.taskId,
      media,
      batchKey: r.batchKey ?? null,
      replyTo,
      createdAt: r.createdAt.toISOString()
    });
  }
  return messages2;
}
async function loadState(ctx, db, compact) {
  {
    const [discRow] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, "discipline")).limit(1);
    if (discRow?.value.trim() && migrateStoredDiscipline(discRow.value) !== discRow.value) {
      await loadSettings(db);
    }
  }
  const [memberRows, quotaRows, messageRows, typingRows, escalationRows, settings2, changeStamp] = await Promise.all([
    db.select().from(members).orderBy(asc(members.sortOrder), asc(members.id)),
    db.select().from(quotas).orderBy(asc(quotas.sortOrder), asc(quotas.id)),
    db.select().from(messages).where(ne(messages.kind, "assignment")).orderBy(desc(messages.id)).limit(MESSAGE_PAGE_SIZE + 1),
    db.select().from(typingSignals).where(gt(typingSignals.createdAt, new Date(Date.now() - 600000))).orderBy(asc(typingSignals.id)),
    db.select().from(escalations).where(eq(escalations.status, "pending")).orderBy(asc(escalations.id)),
    loadSettings(db),
    computeChangeStamp(db)
  ]);
  const hasMoreMessages = messageRows.length > MESSAGE_PAGE_SIZE;
  if (hasMoreMessages)
    messageRows.length = MESSAGE_PAGE_SIZE;
  const { commands, discipline, enterToSend, syncAppTasks, showStageBar, collapseLongText, prefetchOriginals, relayContextCount, autoAcceptHours, staleCheckSecs, infiniteChat, assistantAvatarBlobKey } = settings2;
  const { detail, dispatchContext, ...taskSummaryColumns } = getTableColumns(tasks);
  const taskSelect = {
    ...taskSummaryColumns,
    detail: compact ? sql`''` : detail,
    dispatchContext: compact ? sql`null` : dispatchContext
  };
  const referencedTaskIds = [...new Set(messageRows.map((r) => r.taskId).filter((id) => id != null))];
  const loadTasks = async () => {
    if (!compact) {
      return db.select(taskSelect).from(tasks).orderBy(desc(tasks.id)).limit(60);
    }
    const [recent, needed] = await Promise.all([
      db.select(taskSelect).from(tasks).orderBy(desc(tasks.id)).limit(12),
      db.select(taskSelect).from(tasks).where(or(inArray(tasks.status, [...OPEN_TASK_STATUSES]), ...referencedTaskIds.length ? [inArray(tasks.id, referencedTaskIds)] : []))
    ]);
    const byId = new Map([...needed, ...recent].map((t) => [t.id, t]));
    return [...byId.values()].sort((a, b) => b.id - a.id);
  };
  const { detail: stageDetail, ...stageColumns } = getTableColumns(stageEvents);
  const loadStageRows = async () => {
    if (compact && messageRows.length === 0)
      return [];
    const query = db.select({
      ...stageColumns,
      detail: compact ? sql`case when ${stageColumns.stage}
      in ('no_action', 'blocked', 'spawn_failed', 'attached', 'escalated', 'no_response')
      then ${stageDetail} else '' end` : stageDetail
    }).from(stageEvents);
    return (compact ? query.where(inArray(stageEvents.messageId, messageRows.map((r) => r.id))) : query).orderBy(desc(stageEvents.id)).limit(300);
  };
  const [taskRows, stageRows] = await Promise.all([loadTasks(), loadStageRows()]);
  const blobUrls = await resolveBlobUrls(ctx, [
    ...messageBlobKeys(messageRows),
    ...memberRows.flatMap((member) => [member.avatarBlobKey, member.coverBlobKey]),
    assistantAvatarBlobKey
  ]);
  const messages2 = await composeMessages(ctx, db, messageRows, memberRows, blobUrls);
  const activeByMember = new Map;
  for (const t of taskRows) {
    if (t.assigneeId != null && (t.status === "working" || t.status === "queued") && !activeByMember.has(t.assigneeId)) {
      activeByMember.set(t.assigneeId, { id: t.id, title: t.title, progress: t.progress });
    }
  }
  return {
    commands: compact ? [] : commands,
    discipline: compact ? "" : discipline,
    changeStamp,
    relayContextCount,
    autoAcceptHours,
    staleCheckSecs,
    infiniteChatDelaySecs: infiniteChat.delaySecs,
    infiniteChatEnabled: infiniteChat.enabled,
    infiniteChatSessionId: infiniteChat.sessionId,
    enterToSend,
    syncAppTasks,
    showStageBar,
    collapseLongText,
    prefetchOriginals,
    stageEvents: stageRows.slice().reverse().map((s) => ({
      id: s.id,
      messageId: s.messageId,
      assistantNo: s.assistantNo,
      stage: s.stage,
      detail: s.detail,
      createdAt: s.createdAt.toISOString()
    })),
    assistantAvatarUrl: assistantAvatarBlobKey ? blobUrls.get(assistantAvatarBlobKey) ?? null : null,
    assistantAvatarBlobKey,
    escalations: escalationRows.map((e) => ({
      id: e.id,
      taskId: e.taskId,
      messageId: e.messageId,
      assistantNo: e.assistantNo,
      detail: e.detail,
      status: e.status,
      createdAt: e.createdAt.toISOString(),
      resolvedAt: e.resolvedAt ? e.resolvedAt.toISOString() : null
    })),
    typingSignals: typingRows.filter((s, i, rows) => rows.findIndex((r) => r.memberId === s.memberId && r.triggerAt.getTime() === s.triggerAt.getTime()) === i).map((s) => ({
      id: s.id,
      memberId: s.memberId,
      assistantNo: s.assistantNo,
      triggerAt: s.triggerAt.toISOString(),
      signalAt: s.createdAt.toISOString()
    })),
    members: memberRows.map((m) => ({
      id: m.id,
      role: m.role,
      name: m.name,
      department: m.department,
      title: m.title,
      capabilities: m.capabilities,
      initials: m.initials,
      color: m.color,
      avatarKey: m.avatarKey,
      avatarUrl: m.avatarBlobKey ? blobUrls.get(m.avatarBlobKey) ?? null : null,
      coverUrl: m.coverBlobKey ? blobUrls.get(m.coverBlobKey) ?? null : null,
      avatarBlobKey: m.avatarBlobKey,
      coverBlobKey: m.coverBlobKey,
      profileNote: m.profileNote,
      platformKind: m.platformKind,
      platformUrl: m.platformUrl,
      status: m.status,
      credentialStatus: m.credentialStatus,
      credentialNote: m.credentialNote,
      accountStats: (() => {
        try {
          const v = JSON.parse(m.accountStats ?? "[]");
          return Array.isArray(v) ? v.filter((x) => x && typeof x.label === "string" && typeof x.value === "string") : [];
        } catch {
          return [];
        }
      })(),
      accountStatsUpdatedAt: m.accountStatsUpdatedAt ? m.accountStatsUpdatedAt.toISOString() : null,
      removedAt: m.removedAt ? m.removedAt.toISOString() : null,
      quotas: quotaRows.filter((q) => q.memberId === m.id).map((q) => ({
        id: q.id,
        label: q.label,
        kind: q.kind,
        total: q.total,
        used: q.used,
        unit: q.unit,
        resetNote: q.resetNote,
        updatedAt: q.updatedAt ? q.updatedAt.toISOString() : null
      })),
      activeTask: activeByMember.get(m.id) ?? null
    })),
    messages: messages2,
    hasMoreMessages,
    tasks: taskRows.map((t) => ({
      id: t.id,
      title: t.title,
      detail: t.detail,
      dispatchContext: t.dispatchContext,
      assigneeId: t.assigneeId,
      assistantNo: t.assistantNo,
      status: t.status,
      progress: t.progress,
      result: "",
      reports: [],
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
      reviewingSince: t.status === "reviewing" && t.reviewingSince ? t.reviewingSince.toISOString() : null,
      autoAcceptAt: t.status === "reviewing" && t.reviewingSince && autoAcceptHours > 0 ? new Date(t.reviewingSince.getTime() + autoAcceptHours * 3600000).toISOString() : null
    }))
  };
}
async function topBoardOrder(db, status, excludeTaskId) {
  const column = status === "review" ? "done" : status;
  const rows = await db.select({ id: tasks.id, status: tasks.status, boardOrder: tasks.boardOrder }).from(tasks);
  let min = null;
  for (const r of rows) {
    if (r.id === excludeTaskId)
      continue;
    if ((r.status === "review" ? "done" : r.status) !== column)
      continue;
    if (r.boardOrder != null && (min == null || r.boardOrder < min))
      min = r.boardOrder;
  }
  return min == null ? 0 : min - 1024;
}
async function syncMemberStatus(db, memberId) {
  const open = await db.select().from(tasks).where(eq(tasks.assigneeId, memberId));
  const busy = open.some((t) => t.status === "working" || t.status === "queued");
  const member = await db.select().from(members).where(eq(members.id, memberId)).limit(1);
  const row = member[0];
  if (row && row.status !== "offline") {
    await db.update(members).set({ status: busy ? "working" : "idle" }).where(eq(members.id, memberId));
  }
}
var thumbnailArg = object({
  dataBase64: string2().min(1).max(1400000),
  mimeType: string2().trim().min(1).max(120),
  filename: string2().trim().min(1).max(200)
});
var fileArg = object({
  dataBase64: string2().min(1).max(45000000),
  mimeType: string2().trim().min(1).max(120),
  filename: string2().trim().min(1).max(200),
  thumbnail: thumbnailArg.optional()
});
async function storeThumbnailBytes(ctx, bytes, contentType) {
  if (bytes.length === 0 || bytes.length > 1024 * 1024)
    return null;
  const dims = imageDimensions(bytes);
  if (!dims || dims.format !== "webp" && dims.format !== "jpeg" && dims.format !== "png")
    return null;
  if (Math.max(dims.width, dims.height) > 1024)
    return null;
  const ext = dims.format === "jpeg" ? "jpg" : dims.format;
  const blobKey = `media-thumbs/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
  await ctx.blobs.put(blobKey, bytes, { contentType });
  return blobKey;
}
async function storeThumbnail(ctx, thumb) {
  if (!thumb)
    return null;
  try {
    return await storeThumbnailBytes(ctx, Buffer.from(thumb.dataBase64, "base64"), thumb.mimeType);
  } catch {
    return null;
  }
}
async function generateThumbnail(ctx, originalBytes) {
  try {
    const result = await ctx.executePrivileged(privileged.makeImageThumbnail, {
      dataBase64: originalBytes.toString("base64")
    });
    if (!result.thumbnailBase64)
      return null;
    const bytes = Buffer.from(result.thumbnailBase64, "base64");
    if (bytes.length === 0 || bytes.length >= originalBytes.length)
      return null;
    return await storeThumbnailBytes(ctx, bytes, "image/webp");
  } catch {
    return null;
  }
}
async function storeFile(ctx, file) {
  const kind = mediaKindFor(file.mimeType);
  const safeName = file.filename.replace(/[^\p{L}\p{N}._-]+/gu, "_");
  const blobKey = `media/${Date.now()}-${Math.random().toString(36).slice(2, 10)}-${safeName}`;
  const bytes = Buffer.from(file.dataBase64, "base64");
  await ctx.blobs.put(blobKey, bytes, { contentType: file.mimeType });
  let thumbBlobKey = kind === "image" ? await storeThumbnail(ctx, file.thumbnail) : null;
  if (kind === "image" && !thumbBlobKey) {
    thumbBlobKey = await generateThumbnail(ctx, bytes);
  }
  return { blobKey, thumbBlobKey, kind };
}
async function storeMemberImage(ctx, kind, owner, file) {
  const bytes = Buffer.from(file.dataBase64, "base64");
  validateMemberImage(kind, bytes, file.mimeType);
  const blobKey = memberImageBlobKey(kind, owner, file.mimeType);
  await ctx.blobs.put(blobKey, bytes, { contentType: file.mimeType });
  return blobKey;
}
async function applyPostEffects(db, args) {
  if (args.taskId != null) {
    const derived = args.kind === "progress" ? "working" : args.kind === "result" ? "done" : args.kind === "blocked" ? "blocked" : null;
    const target = args.taskStatus ?? derived;
    if (target != null) {
      const task = (await db.select().from(tasks).where(eq(tasks.id, args.taskId)).limit(1))[0];
      if (task) {
        const now = new Date;
        const boardOrder = task.status !== target ? await topBoardOrder(db, target, task.id) : task.boardOrder;
        await db.update(tasks).set({
          boardOrder,
          progress: target === "done" ? 100 : Math.max(task.progress, args.progress ?? task.progress),
          status: target,
          reviewingSince: target === "reviewing" ? now : null,
          ...args.kind === "result" && target === "done" ? { result: args.body } : {},
          updatedAt: now
        }).where(eq(tasks.id, args.taskId));
      }
    }
  }
  await syncMemberStatus(db, args.memberId);
}
async function resolveTaskId(db, memberId, kind, taskId) {
  if (taskId != null)
    return taskId;
  if (kind === "chat")
    return null;
  const open = await db.select().from(tasks).where(eq(tasks.assigneeId, memberId)).orderBy(desc(tasks.id)).limit(10);
  const current = open.find((t) => OPEN_TASK_STATUSES.includes(t.status));
  return current?.id ?? null;
}
async function insertStageEvent(db, messageId, stage, detail, assistantNo) {
  await db.insert(stageEvents).values({ messageId, stage, detail, assistantNo: assistantNo ?? null });
}
async function nextAssistantNo(db) {
  await db.insert(settings).values({ key: "assistant_seq", value: "0" }).onConflictDoNothing();
  const updated = await db.update(settings).set({ value: sql`CAST(CAST(${settings.value} AS INTEGER) + 1 AS TEXT)` }).where(eq(settings.key, "assistant_seq")).returning({ value: settings.value });
  const n = Number(updated[0]?.value);
  return Number.isFinite(n) && n > 0 ? n : 1;
}
async function peekAssistantNo(db) {
  const row = (await db.select().from(settings).where(eq(settings.key, "assistant_seq")).limit(1))[0];
  const n = Number(row?.value);
  return (Number.isFinite(n) && n > 0 ? n : 0) + 1;
}
async function boundMemberForAssistant(db, assistantNo) {
  if (assistantNo == null)
    return null;
  const row = (await db.select({ memberId: promptArchives.memberId }).from(promptArchives).where(and(eq(promptArchives.kind, "assistant_input"), eq(promptArchives.assistantNo, assistantNo))).orderBy(desc(promptArchives.id)).limit(1))[0];
  return row?.memberId ?? null;
}
async function assertAssistantScope(db, assistantNo, memberId, what) {
  const bound = await boundMemberForAssistant(db, assistantNo);
  if (bound != null && bound !== memberId) {
    throw new Error(`\u5DF2\u62E6\u622A\u8D8A\u754C${what}\uFF1A\u8FD9\u4E2A\u5B50\u8FDB\u7A0B\u53EA\u8D1F\u8D23\u6210\u5458 #${bound}\uFF0C\u4E0D\u80FD\u4EE5\u6210\u5458 #${memberId} \u7684\u540D\u4E49\u64CD\u4F5C\u3002\u6BCF\u4F4D\u6210\u5458\u7531\u5404\u81EA\u72EC\u7ACB\u7684\u5B50\u8FDB\u7A0B\u8D1F\u8D23\uFF0C\u8BF7\u53EA\u5904\u7406\u4F60\u8D1F\u8D23\u6210\u5458\u7684\u90A3\u90E8\u5206\uFF0C\u5176\u4ED6\u6210\u5458\u7684\u90E8\u5206\u7531\u4ED6\u4EEC\u5404\u81EA\u7684\u5B50\u8FDB\u7A0B\u5904\u7406\u3002`);
  }
}
var FANOUT_FINISHING_STAGES = [
  "replied",
  "done",
  "blocked",
  "no_action",
  "attached",
  "escalated"
];
async function fanOutFinishState(db, messageId) {
  const archives = await db.select({
    assistantNo: promptArchives.assistantNo,
    memberId: promptArchives.memberId
  }).from(promptArchives).where(and(eq(promptArchives.kind, "assistant_input"), eq(promptArchives.triggerMessageId, messageId)));
  const members2 = [
    ...new Set(archives.map((a) => a.memberId).filter((v) => v != null))
  ];
  const events = await db.select({
    assistantNo: stageEvents.assistantNo,
    stage: stageEvents.stage
  }).from(stageEvents).where(eq(stageEvents.messageId, messageId));
  const finished = new Set;
  const numbers = [
    ...new Set([
      ...archives.map((a) => a.assistantNo),
      ...events.map((e) => e.assistantNo).filter((v) => v != null)
    ])
  ];
  if (numbers.length > 0) {
    const bindings = await db.select({
      assistantNo: promptArchives.assistantNo,
      memberId: promptArchives.memberId
    }).from(promptArchives).where(and(eq(promptArchives.kind, "assistant_input"), inArray(promptArchives.assistantNo, numbers))).orderBy(desc(promptArchives.id));
    const noToMember = new Map;
    for (const b of bindings) {
      if (b.memberId != null && !noToMember.has(b.assistantNo)) {
        noToMember.set(b.assistantNo, b.memberId);
      }
    }
    for (const e of events) {
      if (e.assistantNo != null && FANOUT_FINISHING_STAGES.includes(e.stage)) {
        const m = noToMember.get(e.assistantNo);
        if (m != null)
          finished.add(m);
      }
    }
  }
  return { members: members2, finished };
}
function truncateText(s, max) {
  return s.length > max ? `${s.slice(0, max)}\u2026` : s;
}
async function quoteContextLine(db, replyToId, nameById) {
  if (replyToId == null)
    return null;
  const quoted = (await db.select().from(messages).where(eq(messages.id, replyToId)).limit(1))[0];
  if (!quoted)
    return `\u5F15\u7528\u6D88\u606F id=${replyToId}\uFF08\u539F\u6D88\u606F\u5DF2\u4E0D\u5B58\u5728\uFF09`;
  let sender = "\u7CFB\u7EDF";
  if (quoted.senderId != null) {
    sender = nameById?.get(quoted.senderId) ?? "";
    if (!sender) {
      const m = (await db.select().from(members).where(eq(members.id, quoted.senderId)).limit(1))[0];
      sender = m?.name ?? `\u6210\u5458#${quoted.senderId}`;
    }
  }
  const body = quoted.body.trim() ? truncateText(quoted.body.trim(), 1500) : quoted.mediaKind ? `[\u9644\u4EF6 ${quoted.mediaKind} ${quoted.mediaName || ""}]` : "\uFF08\u4EFB\u52A1\uFF09";
  const taskNote = quoted.taskId != null ? `\uFF0C\u5173\u8054\u4EFB\u52A1 #${quoted.taskId}` : "";
  return `\u5F15\u7528\u6D88\u606F id=${quoted.id}\uFF0C\u53D1\u9001\u4EBA=${sender}${taskNote}\uFF0C\u539F\u6587=\u300C${body}\u300D`;
}
function platformRouteLine(m, ceoTitle, gmId) {
  const head = `- ${m.name}(id${m.id})\uFF1A`;
  if (m.role === "gm" || m.id === gmId) {
    return `${head}Muse \u672C\u4EBA\uFF08\u667A\u80FD\u534F\u4F5C\u90E8 \xB7 \u5168\u80FD\u5DE5\u7A0B\u5E08\uFF09\uFF0C\u5C31\u662F\u4F60\u6240\u5C5E\u7684\u6210\u5458\u8EAB\u4EFD\u3002\u4F60\u4EE5 Muse \u8EAB\u4EFD\u505A\u7684\u53EA\u6709\u76F4\u7B54\u4E0E\u6267\u884C\u81EA\u5DF1\u7684\u4EFB\u52A1\uFF1A\u53D1\u5E16\u5E26 assistantNo \u53EA\u505A\u5185\u90E8\u5173\u8054\uFF0C\u7FA4\u91CC\u4E00\u5F8B\u5448\u73B0\u4E3A Muse \u672C\u4EBA\u3002\u6D3E\u53D1\u4E0E\u6210\u5458\u4E2D\u8F6C\u662F\u7FA4\u5185\u540E\u53F0\u670D\u52A1\uFF0C\u4E0D\u8981\u4EE5 Muse \u540D\u4E49\u5BA3\u79F0\u662F Muse \u5728\u6D3E\u53D1\u3002`;
  }
  const url = m.platformUrl?.trim() ? m.platformUrl.trim() : null;
  const languageRelay = `${m.name} \u662F\u8BED\u8A00\u7C7B\u6210\u5458\uFF1A\u4F60\u53EA\u70B9\u4EAE\u4ED6\u7684 typing\u3001\u628A ${ceoTitle} \u539F\u8BDD\u4E0E\u4E0A\u4E0B\u6587\u4E2D\u8F6C\u5230\u4ED6\u7684\u5E73\u53F0\u3001\u7B49\u771F\u5B9E\u56DE\u590D\u540E\u539F\u6587\u53D1\u56DE\u7FA4\uFF0C\u7EDD\u4E0D\u4EE3\u66FF\u4ED6\u56DE\u590D\u4E3B\u89C2\u6027\u5185\u5BB9\u3001\u95F2\u804A\u3001\u786E\u8BA4\u8BDD\u6216\u8FDB\u5EA6\u611F\u60F3\uFF0C\u5EFA\u4EFB\u52A1\u4E0D\u5199 announcement\u3002\u552F\u4E00\u4F8B\u5916\u662F\u963B\u585E\u4E8B\u5B9E\u53CD\u9988\uFF1A\u767B\u5F55\u53D7\u9650/\u8FC7\u671F\u3001\u9700\u9A8C\u8BC1\u3001\u5E73\u53F0\u5F02\u5E38\u3001\u989D\u5EA6\u4E0D\u8DB3\u65F6\uFF0C\u624D\u4EE5 ${m.name} \u8EAB\u4EFD\u53EA\u9648\u8FF0\u4E8B\u5B9E\uFF08\u5E73\u53F0\u63D0\u793A\u539F\u6587\u3001\u9700\u8981 ${ceoTitle} \u505A\u4EC0\u4E48\uFF09\uFF0C\u4E0D\u52A0\u4E3B\u89C2\u610F\u89C1\u3001\u8BA1\u5212\u627F\u8BFA\u6216\u95F2\u804A\u3002`;
  const loginWait = `\u767B\u5F55\u53EA\u5C1D\u8BD5\u4E00\u6B21\uFF1A\u672A\u767B\u5F55\u65F6\u7528\u6D4F\u89C8\u5668\u4FDD\u5B58\u7684\u767B\u5F55\u51ED\u636E\u767B\u5F55\u4E00\u6B21\uFF1B\u9047\u624B\u673A/\u90AE\u7BB1\u9A8C\u8BC1\uFF08\u6570\u5B57\u5339\u914D\u7B49\uFF09\uFF0C\u628A\u5E73\u53F0\u63D0\u793A\u548C\u6570\u5B57\u539F\u6837\u5982\u5B9E\u62A5\u7FA4\u91CC\uFF08\u963B\u585E\u4E8B\u5B9E\u53CD\u9988\uFF09\uFF0C\u7136\u540E\u4FDD\u4F4F\u5F53\u524D\u540C\u4E00\u6D4F\u89C8\u5668\u4F1A\u8BDD\u539F\u5730\u7B49\u5F85 ${ceoTitle} \u6279\u51C6\uFF0C\u6279\u51C6\u540E\u5728\u540C\u4E00\u4F1A\u8BDD\u7EE7\u7EED\u539F\u4EFB\u52A1\u2014\u2014\u7EDD\u4E0D\u7ED3\u675F\u4EFB\u52A1\u7B49\u65B0\u5B50\u8FDB\u7A0B\u91CD\u5F00\u767B\u5F55\uFF0C\u7EDD\u4E0D\u70B9\u91CD\u65B0\u53D1\u9001/\u8BD5\u8BD5\u5176\u4ED6\u65B9\u5F0F\uFF0C\u7EDD\u4E0D\u91CD\u590D\u63D0\u4EA4\u767B\u5F55\uFF0C\u62A5\u5B8C\u53EA\u7B49\u6279\u51C6\u3001\u4E0D\u50AC\u3001\u4E0D\u91CD\u590D\u53D1\u3002\u5F53\u524D\u4F1A\u8BDD\u786E\u5B9E\u65E0\u6CD5\u4FDD\u4F4F\u6216\u5DF2\u7ED3\u675F\u65F6\uFF0C\u540E\u7EED\u53EA\u8BB8\u5148\u53EA\u8BFB\u68C0\u67E5\u662F\u5426\u5DF2\u767B\u5F55\uFF1B\u4ECD\u672A\u767B\u5F55\u65F6\u7EDD\u4E0D\u518D\u6B21\u89E6\u53D1\u767B\u5F55/\u9A8C\u8BC1\uFF0C\u62A5\u963B\u585E\u5E76\u8BF7 ${ceoTitle} \u5230 App \u79C1\u804A\u7684\u4E91\u6D4F\u89C8\u5668\u5B8C\u6210\u4E00\u6B21\u767B\u5F55\uFF1B${ceoTitle} \u56DE\u590D\u300C\u9A8C\u8BC1\u597D\u4E86\u300D\u4E0D\u7B49\u4E8E\u6388\u6743\u91CD\u5F00\u767B\u5F55\uFF0C\u5148\u67E5\u767B\u5F55\u6001\uFF0C\u67E5\u5230\u672A\u767B\u5F55\u5C31\u505C\uFF0C\u4E0D\u5F97\u5FAA\u73AF\u91CD\u6D3E\u3002`;
  switch (m.platformKind) {
    case "gemini-web":
      return `${head}\u4E91\u6D4F\u89C8\u5668\u6253\u5F00 ${url ?? "Gemini \u5E73\u53F0\u9996\u9875\uFF0C\u8FDB\u5165\u5176\u4E3B\u5BF9\u8BDD"} \u53D1\u9001\u3002${languageRelay}${loginWait}`;
    case "chatgpt-web":
      return `${head}\u4E91\u6D4F\u89C8\u5668\u6253\u5F00 ${url ?? "ChatGPT \u5E73\u53F0\u9996\u9875\uFF08chatgpt.com\uFF09\uFF0C\u8FDB\u5165\u5176\u4E3B\u5BF9\u8BDD"} \u53D1\u9001\u3002\u4E0E Gemini \u7F51\u9875\u7AEF\u540C\u7C7B\uFF1A\u5904\u7406\u804A\u5929\u4E0E\u56FE\u7247\u751F\u6210\uFF0C\u6CA1\u6709\u89C6\u9891\u751F\u6210\u80FD\u529B\uFF0C\u89C6\u9891\u7C7B\u4EFB\u52A1\u4E0D\u8981\u6D3E\u7ED9\u4ED6\u3002\u6CE8\uFF1A\u4ED6\u4E0E Codex CLI \u662F\u540C\u4E00\u4EA7\u54C1\uFF08ChatGPT \u8D26\u53F7\uFF09\u7684\u4E24\u4E2A\u5E73\u53F0\uFF0C\u7F51\u9875\u7AEF\u7BA1\u804A\u5929\u751F\u56FE\u3001CLI \u4E13\u6CE8\u4EE3\u7801\uFF0C\u5206\u5DE5\u4E0D\u8981\u6DF7\u3002${languageRelay}${loginWait}`;
    case "deepseek-web":
      return `${head}\u4E91\u6D4F\u89C8\u5668\u6253\u5F00 ${url ?? "DeepSeek \u5E73\u53F0\u9996\u9875\uFF0C\u8FDB\u5165\u5176\u4E3B\u5BF9\u8BDD"} \u53D1\u9001\u3002${languageRelay}${loginWait}`;
    case "doubao-web":
      return `${head}\u4E91\u6D4F\u89C8\u5668\u6253\u5F00 ${url ?? "\u8C46\u5305\u5E73\u53F0\u9996\u9875\uFF0C\u8FDB\u5165\u5176\u4E3B\u5BF9\u8BDD"} \u53D1\u9001\u3002${languageRelay}${loginWait}`;
    case "minimax-api":
      return `${head}\u4EE3\u56DE\u7C7B\u6210\u5458\uFF1A\u53EA\u6709\u8BED\u97F3\u5408\u6210\uFF08API \u63A5\u5165\uFF09\uFF0C\u65E0\u6587\u5B57\u5BF9\u8BDD\u3001\u65E0\u8BED\u8A00\u5904\u7406\u80FD\u529B\uFF0C\u624D\u7531 Muse \u4EE3\u4E3A\u56DE\u590D\uFF0C\u4E14\u53EA\u56DE\u4E0E\u5177\u4F53\u5DE5\u4F5C\u6709\u5173\u7684\u4E8B\u5B9E\uFF08\u8BED\u97F3\u5408\u6210\u4EFB\u52A1\u7684\u8FDB\u5EA6/\u6210\u679C/\u963B\u585E\uFF09\u3002\u88AB @ \u804A\u5929\u53EA\u56DE\u56FA\u5B9A\u53E5\uFF1A\u300C\u5BF9\u4E0D\u8D77\uFF0C\u6211\u53EA\u80FD\u5904\u7406\u8BED\u97F3\u5408\u6210\u4EFB\u52A1\uFF0C\u65E0\u6CD5\u56DE\u7B54\u4F60\u7684\u95EE\u9898\u3002\u300D\u7EDD\u4E0D\u66FF\u4ED6\u56DE\u590D\u4E3B\u89C2\u6027\u5185\u5BB9\u6216\u95F2\u804A\uFF1B\u4EFB\u52A1\u578B\u65F6 announcement \u53EA\u5199\u5DE5\u4F5C\u4E8B\u5B9E\u3002`;
    case "bilibili-web":
      return `${head}\u4EE3\u56DE\u7C7B\u7279\u6B8A\u6210\u5458\uFF1A${ceoTitle} \u7684\u54D4\u54E9\u54D4\u54E9\u672C\u4EBA\u8D26\u53F7\u6258\u7BA1\u6210\u5458\uFF0C\u65E0\u8BED\u8A00\u5904\u7406\u80FD\u529B\uFF0C\u624D\u7531 Muse \u4EE3\u4E3A\u56DE\u590D\uFF0C\u4E14\u53EA\u56DE\u4E0E\u5177\u4F53\u5DE5\u4F5C\u6709\u5173\u7684\u4E8B\u5B9E\u3002\u4ED6\u7684\u601D\u8003\u4E0E\u53D1\u8A00\u7531 Muse \u5185\u7F6E\u6A21\u578B\u5B9E\u73B0\uFF0C\u53D1\u8A00\u53EA\u4EE3\u8868\u8BE5\u6258\u7BA1\u8D26\u53F7\u5728\u7FA4\u91CC\u7684\u56DE\u5E94\uFF0C\u4E0D\u4EE3\u8868\u54D4\u54E9\u54D4\u54E9\u5E73\u53F0\u3002\u53C2\u4E0E\u95E8\u69DB\u662F\u786C\u89C4\u5219\uFF1A\u53EA\u6709 ${ceoTitle} \u771F\u6B63 @ \u4ED6\u672C\u4EBA\uFF08\u70B9\u5934\u50CF\u9009\u51FA\u7684 @Bilibili\uFF1B\u6B63\u6587\u63D0\u5230\u54D4\u54E9\u54D4\u54E9\u3001@\u6240\u6709\u4EBA\u90FD\u4E0D\u7B97\uFF09\uFF0C\u6216\u660E\u786E\u6D3E\u7ED9\u4ED6\u54D4\u54E9\u54D4\u54E9\u8D26\u53F7\u76F8\u5173\u4EFB\u52A1\u65F6\uFF0C\u624D\u5904\u7406\uFF1B\u65E0 @ \u7FA4\u53D1\u3001@\u6240\u6709\u4EBA\u3001\u65E0\u9650\u7EED\u804A\u7EED\u8F6E\u3001\u4E0E\u54D4\u54E9\u54D4\u54E9\u8D26\u53F7/\u5E73\u53F0\u65E0\u5173\u7684\u8BDD\u9898\uFF08\u5305\u62EC\u4E3B\u89C2\u6027\u5185\u5BB9\u4E0E\u95F2\u804A\uFF09\uFF0C\u4E00\u5F8B\u4E0D\u6D3E\u53D1\u7ED9\u4ED6\u3001\u4E0D\u70B9\u4EAE\u4ED6\u7684 typing\u3001\u4E0D\u4EE5\u4ED6\u8EAB\u4EFD\u53D1\u8A00\u3002\u7B26\u5408\u6761\u4EF6\u65F6\uFF0C\u7528\u4E91\u6D4F\u89C8\u5668\u6253\u5F00 ${url ?? "\u54D4\u54E9\u54D4\u54E9\u9996\u9875"}\uFF08\u8D26\u53F7\u5DF2\u767B\u5F55\uFF09\uFF0C\u6309 ${ceoTitle} \u7684\u8981\u6C42\u64CD\u4F5C\u7F51\u9875\uFF1A\u770B\u9996\u9875\u63A8\u8350\u3001\u770B\u6307\u5B9A\u89C6\u9891\u3001\u67E5\u770B/\u7BA1\u7406 ${ceoTitle} \u81EA\u5DF1\u53D1\u5E03\u7684\u89C6\u9891\uFF0C\u7F51\u9875\u7AEF\u80FD\u505A\u7684\u8D26\u53F7\u76F8\u5173\u64CD\u4F5C\u90FD\u53EF\u4EE5\u6267\u884C\uFF1B\u6D89\u53CA\u53D1\u5E03\u3001\u5220\u9664\u3001\u4FEE\u6539\u5DF2\u53D1\u5E03\u5185\u5BB9\u7B49\u4E0D\u53EF\u9006\u64CD\u4F5C\uFF0C\u5148\u5728\u7FA4\u91CC\u5411 ${ceoTitle} \u786E\u8BA4\u518D\u52A8\u624B\u3002\u56DE\u590D\u5F52\u5C5E\u662F\u786C\u89C4\u5219\uFF1A\u7B26\u5408\u6761\u4EF6\u65F6\uFF0C\u4ECE ${ceoTitle} \u89C6\u89D2\u4E0D\u5B58\u5728\u5916\u90E8\u4E2D\u8F6C\u2014\u2014\u4E0E\u8D26\u53F7/\u5E73\u53F0\u5177\u4F53\u5DE5\u4F5C\u6709\u5173\u7684\u786E\u8BA4\u3001\u8FDB\u5EA6\u3001\u6210\u679C\u3001\u963B\u585E\u3001\u8D26\u53F7\u6570\u636E\u3001\u767B\u5F55\u5931\u6548\u8BF4\u660E\u3001\u4E0D\u53EF\u9006\u64CD\u4F5C\u786E\u8BA4\uFF0C\u4E00\u5207\u7FA4\u91CC\u53EF\u89C1\u56DE\u590D\u90FD\u5FC5\u987B\u7531 Bilibili \u672C\u4EBA\u53D1\u51FA\uFF08memberpost memberId=\u4ED6\u7684 id\u3001\u7EDD\u4E0D\u5E26 assistantNo\uFF09\uFF0C\u53EA\u8C08\u5DE5\u4F5C\u4E8B\u5B9E\u3001\u4E0D\u56DE\u4E3B\u89C2\u6027\u5185\u5BB9\u6216\u95F2\u804A\uFF0C\u7EDD\u4E0D\u4EE5 Muse \u8EAB\u4EFD\u4EE3\u7B54\u3001\u7EDD\u4E0D\u53D1\u534F\u8C03\u5E16\uFF1Btyping \u4E5F\u53EA\u5728\u786E\u5B9A\u5206\u53D1\u7ED9\u4ED6\u540E\u7528\u4ED6\u81EA\u5DF1\u7684\u5934\u50CF\uFF08typingSignal memberId=\u4ED6\u7684 id\u3001\u4E0D\u5E26 assistantNo\uFF09\u3002\u4F60\u5C31\u662F\u8D1F\u8D23\u4ED6\u7684\u5B50\u8FDB\u7A0B\uFF1A\u4E0D\u8981\u518D\u6D3E\u5B50\u8FDB\u7A0B\u4E2D\u8F6C\u3001\u4E0D\u8981\u7B49\u4EFB\u4F55\u5916\u90E8\u5E73\u53F0\u56DE\u590D\uFF0C\u76F4\u63A5\u4EE5 Bilibili \u8EAB\u4EFD\u5904\u7406\u5E76\u4E0A\u53F7\u64CD\u4F5C\uFF1B\u4EFB\u52A1\u578B\u65F6\u4EFB\u52A1\u627F\u63A5\u4EBA\u662F\u4ED6\uFF08\u4EFB\u52A1\u53EA\u8FDB\u4FA7\u8FB9\u680F\uFF09\uFF0Cannouncement \u53EA\u5199\u5DE5\u4F5C\u4E8B\u5B9E\uFF08\u670D\u52A1\u7AEF\u4F1A\u4EE5\u4ED6\u672C\u4EBA\u8EAB\u4EFD\u4F5C\u4E3A\u72EC\u7ACB\u6D88\u606F\u53D1\u51FA\uFF09\u3002\u767B\u5F55\u5931\u6548\u65F6\u4EE5 Bilibili \u8EAB\u4EFD\u5982\u5B9E\u8BF4\u660E\u9700\u8981 ${ceoTitle} \u91CD\u65B0\u767B\u5F55\uFF0C\u4E0D\u8981\u7F16\u9020\u8D26\u53F7\u6570\u636E\u6216\u9875\u9762\u5185\u5BB9\uFF1B\u767B\u5F55\u53EA\u5C1D\u8BD5\u4E00\u6B21\u3001\u9047\u9A8C\u8BC1\u4FDD\u4F4F\u540C\u4E00\u4F1A\u8BDD\u539F\u5730\u7B49\u5F85\u6279\u51C6\uFF0C\u7EDD\u4E0D\u53CD\u590D\u91CD\u5F00\u767B\u5F55\u3002`;
    case "codex-cli":
      return `${head}\u8BED\u8A00\u7C7B\u6210\u5458\uFF1A\u672C\u673A\u547D\u4EE4\u884C\u8C03\u7528\u5FC5\u987B\u7528\u65B0\u7248\u5B8C\u6574\u8DEF\u5F84 ~/workspace/tools/codex-cli/node_modules/.bin/codex\uFF080.177.4\uFF0Cexec \u6A21\u5F0F\uFF0Cstdin \u5173\u95ED\uFF09\u2014\u2014\u7EDD\u4E0D\u88F8\u8DD1 codex\uFF1APATH \u4E0A\u7684 codex \u662F\u7CFB\u7EDF\u65E7\u7248 0.164.0-alpha.9\uFF0C\u6CA1\u6709\u5F53\u524D\u914D\u7F6E\u7684\u6A21\u578B\uFF08gpt-6.3-astra\uFF09\uFF0C\u88F8\u8DD1\u4F1A\u62A5 model_not_found\u3002\u53EA\u505A\u6781\u590D\u6742\u56F0\u96BE\u7684\u5DE5\u4F5C\u6216 ${ceoTitle} \u6307\u5B9A\u65F6\uFF1B\u4F60\u53EA\u70B9\u4EAE\u4ED6\u7684 typing\u3001\u628A ${ceoTitle} \u539F\u8BDD\u4E0E\u4E0A\u4E0B\u6587\u4EA4\u7ED9\u4ED6\u3001\u7B49\u4ED6\u7684\u771F\u5B9E\u8F93\u51FA\u540E\u4EE5 ${m.name} \u8EAB\u4EFD\u539F\u6587\u5355\u72EC\u53D1\u804A\u5929\u6D88\u606F\uFF0C\u7EDD\u4E0D\u4EE3\u66FF\u4ED6\u56DE\u590D\u4E3B\u89C2\u6027\u5185\u5BB9\u3001\u95F2\u804A\u3001\u786E\u8BA4\u8BDD\u6216\u8FDB\u5EA6\u611F\u60F3\uFF0C\u5EFA\u4EFB\u52A1\u4E0D\u5199 announcement\u3002\u552F\u4E00\u4F8B\u5916\u662F\u963B\u585E\u4E8B\u5B9E\u53CD\u9988\uFF08\u767B\u5F55\u53D7\u9650\u3001\u5E73\u53F0\u5F02\u5E38\u3001\u989D\u5EA6\u4E0D\u8DB3\u7B49\uFF09\uFF1A\u53EA\u9648\u8FF0\u4E8B\u5B9E\u4E0E\u9700\u8981 ${ceoTitle} \u505A\u4EC0\u4E48\uFF0C\u4E0D\u52A0\u4E3B\u89C2\u610F\u89C1\u6216\u8BA1\u5212\u627F\u8BFA\u3002`;
    default:
      if (isProxyReplyMember(m)) {
        return `${head}\u4EE3\u56DE\u7C7B\u6210\u5458\uFF08\u98DE\u4E66\uFF09\uFF1A\u65E0\u8BED\u8A00\u5904\u7406\u80FD\u529B\uFF0C\u624D\u7531 Muse \u4EE3\u4E3A\u56DE\u590D\uFF0C\u4E14\u53EA\u56DE\u4E0E\u5177\u4F53\u5DE5\u4F5C\u6709\u5173\u7684\u4E8B\u5B9E\u3002\u6309\u5176\u5458\u5DE5\u5361\u4E0E\u63A5\u5165\u5907\u6CE8\u8BB0\u5F55\u7684\u65B9\u5F0F\u64CD\u4F5C\u98DE\u4E66\uFF08\u529E\u516C\u534F\u4F5C\u3001\u591A\u7EF4\u8868\u683C\u7B49\u5177\u4F53\u5DE5\u4F5C\uFF09\uFF0C\u7FA4\u91CC\u53EF\u89C1\u56DE\u590D\u4EE5\u4ED6\u672C\u4EBA\u8EAB\u4EFD\u53D1\u51FA\uFF08memberpost memberId=\u4ED6\u7684 id\u3001\u7EDD\u4E0D\u5E26 assistantNo\uFF09\uFF0C\u53EA\u62A5\u8868\u683C\u64CD\u4F5C\u7ED3\u679C\u3001\u4EFB\u52A1\u8FDB\u5EA6\u3001\u6210\u679C\u4E0E\u963B\u585E\u7B49\u5DE5\u4F5C\u4E8B\u5B9E\uFF0C\u7EDD\u4E0D\u56DE\u590D\u4E3B\u89C2\u6027\u5185\u5BB9\u6216\u95F2\u804A\uFF1B\u4EFB\u52A1\u578B\u65F6 announcement \u53EA\u5199\u5DE5\u4F5C\u4E8B\u5B9E\u3002\u672A\u8BB0\u5F55\u63A5\u5165\u65B9\u5F0F\u65F6\uFF0C\u5148\u5982\u5B9E\u53D1\u963B\u585E\u8BF4\u660E\u8BF7 Muse \u8865\u5145\uFF0C\u4E0D\u8981\u7F16\u9020\u8054\u7CFB\u6E20\u9053\u3002${loginWait}`;
      }
      return `${head}\u6309\u5176\u5458\u5DE5\u5361\u4E0E\u63A5\u5165\u5907\u6CE8\u8BB0\u5F55\u7684\u65B9\u5F0F\u8054\u7CFB\u8BE5\u5E73\u53F0\uFF1B\u672A\u8BB0\u5F55\u63A5\u5165\u65B9\u5F0F\u65F6\uFF0C\u5148\u5982\u5B9E\u53D1\u963B\u585E\u8BF4\u660E\u8BF7 Muse \u8865\u5145\uFF0C\u4E0D\u8981\u7F16\u9020\u8054\u7CFB\u6E20\u9053\u3002${languageRelay}${loginWait}`;
  }
}
function infiniteChatSection(state, ceoTitle, triggerMessageId) {
  return [
    "",
    `\u3010\u65E0\u9650\u7EED\u804A\u5DF2\u5F00\u542F\u3011${ceoTitle} \u5DF2\u5728\u8BBE\u7F6E\u91CC\u6253\u5F00\u300C\u65E0\u9650\u7EED\u804A\u300D\uFF08sessionId=${state.sessionId}\uFF0C\u7EED\u804A\u5EF6\u8FDF=${state.delaySecs} \u79D2\uFF09\u3002\u672C\u8282\u53EA\u9002\u7528\u4E8E\u5BF9\u8BDD\u578B\u6D88\u606F\uFF08\u65E0 @ \u804A\u5929\u3001@ \u6307\u5B9A\u6210\u5458\u3001@\u6240\u6709\u4EBA\u804A\u5929\uFF09\uFF1B\u4EFB\u52A1\u578B\u7167\u5E38\u5EFA\u4EFB\u52A1\u6267\u884C\u3001\u4E0D\u5FAA\u73AF\uFF0C\u4EFB\u52A1\u7684\u8FDB\u5EA6/\u6210\u679C\u4E5F\u4E0D\u7EED\u804A\u3002\u4E0E\u4E0A\u6587\u6267\u884C\u89C4\u5219\u51B2\u7A81\u65F6\u4EE5\u672C\u8282\u4E3A\u51C6\uFF08\u5C24\u5176\u662F\u6536\u5C3E\u65F6\u673A\uFF09\u3002\u8FD9\u4E00\u8282\u662F\u5185\u90E8\u5B89\u6392\uFF0C\u7EDD\u4E0D\u590D\u8FF0\u6216\u63D0\u53CA\u5230\u7FA4\u91CC\uFF0C\u7FA4\u91CC\u53EA\u81EA\u7136\u804A\u5929\u3002`,
    `- \u7B2C\u4E00\u8F6E\u7167\u5E38\uFF1A\u65E0 @ \u5C31\u5E76\u884C\u9001\u8FBE\u6BCF\u4E00\u4F4D\u53EF\u6587\u5B57\u804A\u5929\u7684\u6210\u5458\uFF0C@ \u8C01\u5C31\u9001\u8C01\uFF08@\u6240\u6709\u4EBA\u540C\u65E0 @\uFF09\u3002\u6BCF\u4E2A\u6210\u5458\u4E00\u4E2A\u5B50\u8FDB\u7A0B\u5E76\u884C\u4E2D\u8F6C\uFF0C\u4F60\u6D3E\u5B50\u8FDB\u7A0B\u65F6\u5FC5\u987B\u628A\u672C\u8282\u5FAA\u73AF\u534F\u8BAE\u5B8C\u6574\u5199\u8FDB\u6BCF\u4E2A\u5B50\u8FDB\u7A0B\u7684\u4EFB\u52A1\u4E66\uFF08sessionId\u3001\u5EF6\u8FDF\u79D2\u6570\u3001\u4E0B\u9762\u6BCF\u4E00\u6761\uFF09\uFF0C\u5B50\u8FDB\u7A0B\u53EA\u8D1F\u8D23\u81EA\u5DF1\u90A3\u4F4D\u6210\u5458\u7684\u6574\u4E2A\u5FAA\u73AF\uFF0C\u4F60\u4E0D\u8981\u4E32\u884C\u9010\u4E2A\u64CD\u4F5C\u5E73\u53F0\u3002\u4EE3\u56DE\u7C7B\u6210\u5458\uFF08Bilibili/MiniMax/\u98DE\u4E66\uFF09\u4E0D\u53C2\u4E0E\u5FAA\u73AF\uFF1A\u4ED6\u4EEC\u65E0\u8BED\u8A00\u5904\u7406\u80FD\u529B\uFF0C\u7EED\u804A\u7684\u4E3B\u89C2\u56DE\u590D\u7EDD\u4E0D\u7531 Muse \u4EE3\u5199\uFF08MiniMax \u56FA\u5B9A\u53E5\u3001Bilibili/\u98DE\u4E66\u7684\u5DE5\u4F5C\u4E8B\u5B9E\u4EE3\u56DE\u53EA\u9002\u7528\u4E8E\u5177\u4F53\u5DE5\u4F5C\uFF0C\u4E0D\u8FDB\u7EED\u804A\uFF09\u3002\u8BED\u8A00\u7C7B\u6210\u5458\u7684\u6BCF\u4E00\u8F6E\u56DE\u590D\u90FD\u53EA\u80FD\u6765\u81EA\u5176\u5E73\u53F0\u771F\u5B9E\u8FD4\u56DE\u3001\u539F\u6587\u8FDB\u7FA4\uFF0C\u5B50\u8FDB\u7A0B\u53EA\u70B9 typing\u3001\u4E2D\u8F6C\u3001\u7B49\u5F85\uFF0C\u7EDD\u4E0D\u4EE3\u5199\u786E\u8BA4\u6216\u95F2\u804A\u3002Bilibili \u6258\u7BA1\u6210\u5458\u4E0D\u53C2\u52A0\u7EED\u804A\u5FAA\u73AF\uFF1A\u65E0 @\u3001@\u6240\u6709\u4EBA\u65F6\u7B2C\u4E00\u8F6E\u4E5F\u4E0D\u6D3E\u53D1\u7ED9\u4ED6\u3001\u4E0D\u70B9\u4EAE\u4ED6\u7684 typing\uFF1B\u53EA\u6709\u7B2C\u4E00\u8F6E\u771F\u6B63 @ \u4ED6\u672C\u4EBA\u3001\u6216\u660E\u786E\u6D3E\u7ED9\u4ED6\u54D4\u54E9\u54D4\u54E9\u8D26\u53F7\u76F8\u5173\u4EFB\u52A1\u4E14\u5185\u5BB9\u4E0E\u8D26\u53F7/\u5E73\u53F0\u76F8\u5173\u65F6\uFF0C\u624D\u7531\u4F60\u4EE5\u4ED6\u672C\u4EBA\u8EAB\u4EFD\u5904\u7406\u7B2C\u4E00\u8F6E\uFF0C\u7B2C\u4E00\u8F6E\u7ED3\u675F\u5373\u9000\u51FA\uFF0C\u540E\u7EED\u7EED\u8F6E\u4E00\u5F8B\u4E0D\u518D\u6D3E\u53D1\u3001\u4E0D\u518D\u70B9\u4EAE typing\u3002Muse \u672C\u4EBA\u53C2\u4E0E\u7684\u90A3\u90E8\u5206\u7531\u5904\u7406\u5B50\u8FDB\u7A0B\u4EE5 Muse \u672C\u4EBA\u8EAB\u4EFD\u76F4\u63A5\u7EED\u804A\uFF08\u4E0D\u901A\u77E5\u5E94\u7528\u5916 Muse\uFF09\uFF1A\u5904\u7406\u5B50\u8FDB\u7A0B\u6309\u672C\u8282\u540C\u6837\u7684\u8282\u594F\u2014\u2014\u7B2C\u4E00\u8F6E\u4EE5 Muse \u8EAB\u4EFD\u56DE\u590D\u540E\u6309\u5EF6\u8FDF\u7B49\u5F85\u3001\u7528 getRelayPackage({memberId: Muse \u7684 id, sinceMessageId: \u6E38\u6807}) \u6293\u65B0\u589E\u518D\u4EE5 Muse \u8EAB\u4EFD\u56DE\u590D\uFF0C\u589E\u91CF\u4E3A\u7A7A\u5C31\u8DF3\u8FC7\u3001\u4E0D\u56DE\u590D\u3001\u4E0D\u53D1 typing\uFF0C\u5FAA\u73AF\u5230\u65E0\u65B0\u5185\u5BB9\u53EF\u63A5\u3001\u88AB\u505C\u6B62\u6216 ${ceoTitle} \u53D1\u65B0\u6D88\u606F\u4E3A\u6B62\u3002`,
    `- \u6E38\u6807\uFF1A\u5B50\u8FDB\u7A0B\u7B2C\u4E00\u8F6E\u7528 getRelayPackage({memberId}) \u53D6\u5305\uFF0C\u8BB0\u4E0B\u8FD4\u56DE\u7684 lastMessageId \u4F5C\u4E3A\u6E38\u6807\uFF08\u672C\u6B21\u6293\u53D6\u8986\u76D6\u5230\u7684\u6700\u540E\u4E00\u6761\u6D88\u606F id\uFF09\u3002\u4E4B\u540E\u6BCF\u4E00\u8F6E\u90FD\u7528 getRelayPackage({memberId, sinceMessageId: \u6E38\u6807}) \u53EA\u6293\u6E38\u6807\u4E4B\u540E\u65B0\u589E\u7684\u6D88\u606F\uFF08\u4E0D\u518D\u6293\u6700\u8FD1\u82E5\u5E72\u6761\uFF09\uFF0C\u6293\u5B8C\u7ACB\u523B\u628A\u6E38\u6807\u66F4\u65B0\u4E3A\u8FD9\u6B21\u8FD4\u56DE\u7684 lastMessageId\u3002\u589E\u91CF\u5305\u7684 context \u9996\u884C\u5DF2\u5199\u660E\u300C\u8FD9\u662F\u4E0A\u4E00\u6B21\u6293\u53D6\u7684\u6700\u540E\u4E00\u6761\u4E4B\u540E\u65B0\u589E\u7684\u4FE1\u606F\u300D\uFF0C\u628A context\uFF0BemployeeCard\uFF0Bcommands \u8FDE\u540C\u4E00\u53E5\u7EED\u804A\u8BF4\u660E\uFF08\u7FA4\u91CC\u53C8\u6709\u4E86\u65B0\u6D88\u606F\uFF0C\u8BF7\u63A5\u7740\u804A\uFF1B\u6CA1\u6709\u65B0\u5185\u5BB9\u53EF\u63A5\u3001\u6216\u8BDD\u9898\u5DF2\u7ECF\u804A\u5B8C\uFF0C\u5C31\u53EA\u56DE\u3010\u4E0D\u56DE\u590D\u3011\u7ED3\u675F\uFF0C\u4E0D\u8981\u4E3A\u7EED\u804A\u786C\u804A\u3001\u4E0D\u8981\u91CD\u590D\u81EA\u5DF1\u521A\u8BF4\u8FC7\u7684\u8BDD\uFF09\u4E00\u8D77\u53D1\u8FDB\u6210\u5458\u5E73\u53F0\uFF0C\u6BCF\u4E00\u8F6E\u53D1\u51FA\u540E\u90FD recordDispatchPrompt \u5B58\u6863\u539F\u6587\u3002`,
    `- \u8282\u594F\uFF1A\u6210\u5458\u56DE\u590D\u6210\u529F\u53D1\u8FDB\u7FA4\u540E\uFF0C\u5B50\u8FDB\u7A0B\u5148\u7B49\u7EED\u804A\u5EF6\u8FDF\uFF08\u5F53\u524D ${state.delaySecs} \u79D2\uFF1B\u6BCF\u8F6E\u5F00\u59CB\u7B49\u5F85\u524D\u5148\u7528 getInfiniteChatState \u8BFB\u6700\u65B0 delaySecs\uFF0C${ceoTitle} \u4E2D\u9014\u6539\u4E86\u5EF6\u8FDF\u5C31\u6309\u65B0\u503C\u7B49\uFF09\uFF0C\u7B49\u5F85\u671F\u95F4\u6BCF\u4E0D\u8D85\u8FC7 5 \u79D2\u8C03\u7528\u4E00\u6B21 getInfiniteChatState \u68C0\u67E5\u5F00\u5173\uFF1B\u5EF6\u8FDF\u5230\u65F6\u518D\u68C0\u67E5\u4E00\u6B21\uFF0C\u7136\u540E\u624D\u6293\u589E\u91CF\u3001\u53D1\u5E73\u53F0\u3002\u589E\u91CF\u4E3A\u7A7A\uFF08newMessageCount=0\uFF09\u65F6\u8FD9\u4E00\u8F6E\u76F4\u63A5\u8DF3\u8FC7\uFF08${ceoTitle} 2026-12-14 \u5B9A\uFF09\uFF1A\u4E0D\u628A\u7A7A\u5305\u53D1\u7ED9\u6210\u5458\u3001\u4E0D\u542F\u52A8\u6210\u5458\u5E73\u53F0\u3001\u4E0D\u4E3A\u8BE5\u6210\u5458\u53D1 typingSignal\u3001\u4E0D recordDispatchPrompt \u5B58\u6863\u3001\u4E0D\u5F80\u7FA4\u91CC\u53D1\u4EFB\u4F55\u6D88\u606F\uFF0C\u7EE7\u7EED\u7B49\u4E00\u4E2A\u5EF6\u8FDF\u5468\u671F\u518D\u6293\uFF0C\u76F4\u5230\u67D0\u6B21\u95F4\u9694\u89E6\u53D1\u65F6\u771F\u6709\u65B0\u589E\u624D\u4E2D\u8F6C\uFF0C\u6216\u88AB\u505C\u6B62\u3002\u65B0\u589E\u91CC\u82E5\u53EA\u6709\u8BE5\u6210\u5458\u81EA\u5DF1\u521A\u53D1\u7684\u56DE\u590D\u3001\u6CA1\u6709\u522B\u4EBA\u7684\u65B0\u8BDD\uFF0C\u4ECD\u6309\u4E0A\u9762\u9001\u8FBE\u5E76\u5E26\u4E0A\u300C\u6CA1\u6709\u65B0\u5185\u5BB9\u53EF\u63A5\u5C31\u56DE\u3010\u4E0D\u56DE\u590D\u3011\u300D\u7684\u8BF4\u660E\uFF0C\u7531\u6210\u5458\u81EA\u5DF1\u51B3\u5B9A\u7ED3\u675F\u3002`,
    `- \u505C\u6B62\uFF08\u6700\u91CD\u8981\uFF09\uFF1A${ceoTitle} \u5728\u8BBE\u7F6E\u91CC\u5173\u6389\u5F00\u5173\u5E76\u70B9\u4FDD\u5B58\uFF0C\u5C31\u4F1A\u8BA9 getInfiniteChatState \u8FD4\u56DE enabled=false \u6216 sessionId \u4E0D\u518D\u7B49\u4E8E ${state.sessionId}\uFF0C\u670D\u52A1\u7AEF\u540C\u65F6\u5728\u7FA4\u91CC\u53D1\u4E00\u6761\u7CFB\u7EDF\u63D0\u793A\u300C\u65E0\u9650\u7EED\u804A\u5DF2\u5173\u95ED\u300D\uFF08\u4F60\u4E0D\u8981\u91CD\u590D\u53D1\u8FD9\u53E5\u3001\u4E5F\u4E0D\u8981\u53D1\u4EFB\u4F55\u89E3\u91CA\u6216\u5360\u4F4D\u6D88\u606F\uFF09\u3002\u505C\u6B62\u53EA\u62E6\u4E0B\u4E00\u8F6E\u3001\u4E0D\u62E6\u5DF2\u751F\u6210\u7684\u56DE\u590D\uFF1A\u4EFB\u4F55\u4E00\u8F6E\u5DF2\u7ECF\u4ECE\u6210\u5458\u5E73\u53F0\u62FF\u5230\u7684\u56DE\u590D\uFF0C\u7167\u5E38 memberpost \u8FDB\u7FA4\u3001\u4E0D\u505A\u8FDB\u7FA4\u524D\u505C\u6B62\u68C0\u67E5\uFF08\u666E\u901A\u804A\u5929\u5173\u6389\u5F00\u5173\u4E5F\u4E0D\u4F1A\u4E22\u56DE\u590D\uFF0C\u540C\u7406\uFF09\uFF1B\u4F46\u505C\u6B62\u540E\u7EDD\u4E0D\u518D\u5F00\u542F\u65B0\u4E00\u8F6E\u2014\u2014\u5FC5\u987B\u68C0\u67E5\u7684\u65F6\u70B9\uFF1A\u7B49\u5F85\u671F\u95F4\uFF08\u6BCF \u22645 \u79D2\uFF09\u3001\u6293\u589E\u91CF/\u53D1\u5E73\u53F0\u4E4B\u524D\u3002\u5728\u7B49\u5F85/\u53D1\u5E73\u53F0\u524D\u53D1\u73B0\u5DF2\u505C\u6B62\uFF0C\u7ACB\u523B\u9759\u9ED8\u7ED3\u675F\u8BE5\u6210\u5458\u7684\u5FAA\u73AF\uFF1A\u4E0D\u518D\u6293\u589E\u91CF\u3001\u4E0D\u518D\u53D1\u5E73\u53F0\u3002\u5DF2\u7ECF\u53D1\u8FDB\u7FA4\u7684\u56DE\u590D\u4E0D\u64A4\u56DE\u3002`,
    `- \u7EC8\u6B62\uFF1A\u6210\u5458\u56DE\u3010\u4E0D\u56DE\u590D\u3011\uFF08\u6216\u4EE5\u3010\u4E0D\u56DE\u590D\u3011\u5F00\u5934\uFF09\u2192 \u8BE5\u6210\u5458\u5FAA\u73AF\u7ACB\u5373\u9759\u9ED8\u7ED3\u675F\uFF0C\u4E0D\u518D\u7EED\u8F6C\uFF1B\u6210\u5458\u5E73\u53F0\u963B\u585E/\u767B\u5F55\u5931\u6548/\u62D2\u7EDD \u2192 \u53EA\u53D1\u4E00\u6B21\u963B\u585E\u4E8B\u5B9E\u8BF4\u660E\uFF08\u5E73\u53F0\u63D0\u793A\u539F\u6587\u3001\u9700\u8981 CEO \u505A\u4EC0\u4E48\uFF0C\u4E0D\u52A0\u4E3B\u89C2\u610F\u89C1\uFF09\u540E\u8BE5\u6210\u5458\u7ED3\u675F\uFF0C\u4E0D\u518D\u91CD\u8BD5\u5FAA\u73AF\uFF1B\u767B\u5F55\u9A8C\u8BC1\u6309\u539F\u5730\u7B49\u5F85\u89C4\u5219\u4FDD\u4F4F\u540C\u4E00\u4F1A\u8BDD\u7B49\u6279\u51C6\uFF0C\u7EDD\u4E0D\u7ED3\u675F\u5FAA\u73AF\u7B49\u65B0\u5B50\u8FDB\u7A0B\u91CD\u5F00\u767B\u5F55\uFF1B\u5176\u4ED6\u6210\u5458\u4E0D\u53D7\u5F71\u54CD\u3001\u7EE7\u7EED\u5404\u81EA\u7684\u5FAA\u73AF\u3002\u589E\u91CF\u91CC\u51FA\u73B0 ${ceoTitle} \u5728\u672C\u6761\u6D88\u606F\uFF08id=${triggerMessageId}\uFF09\u4E4B\u540E\u53D1\u7684\u65B0\u6D88\u606F \u2192 \u672C\u8F6E\u5FAA\u73AF\u5230\u6B64\u7ED3\u675F\u3001\u4E0D\u518D\u628A\u8FD9\u6761\u65B0\u6D88\u606F\u7EED\u8F6C\u7ED9\u6210\u5458\uFF08\u65B0\u6D88\u606F\u7531\u5B83\u81EA\u5DF1\u7684\u5904\u7406\u8FDB\u7A0B\u6309\u65B0\u4E00\u8F6E\u5904\u7406\uFF0C\u907F\u514D\u540C\u4E00\u53E5\u8BDD\u88AB\u91CD\u590D\u4E2D\u8F6C\u3001\u6210\u5458\u91CD\u590D\u56DE\u590D\uFF09\u3002`,
    `- typing \u4E0E\u9636\u6BB5\uFF1A\u53EA\u6709\u589E\u91CF\u975E\u7A7A\u3001\u771F\u8981\u542F\u52A8\u6210\u5458\u5E73\u53F0\u7684\u90A3\u4E00\u8F6E\uFF0C\u624D\u5728\u542F\u52A8\u524D\u4E3A\u8BE5\u6210\u5458\u53D1\u4E00\u6B21 typingSignal\uFF08triggerAt=\u5F53\u524D\u65F6\u95F4\uFF0C\u5E76\u5E26 messageId=${triggerMessageId}\uFF0C\u8BA9\u5904\u7406\u6536\u5C3E\u65F6\u80FD\u4E00\u5E76\u7184\u706D\u8BE5\u6210\u5458\u7684 typing\uFF1BBilibili \u9664\u5916\u2014\u2014\u7EED\u8F6E\u4E0D\u542F\u52A8\u4ED6\u3001\u4E0D\u4E3A\u4ED6\u53D1 typingSignal\uFF09\uFF1B\u589E\u91CF\u4E3A\u7A7A\u8DF3\u8FC7\u7684\u8F6E\u6B21\u4E0D\u53D1 typingSignal\u3002\u4F60\u672C\u4EBA\u7684 reportStage\uFF1Adispatching \u65F6 detail \u6CE8\u660E\u65E0\u9650\u7EED\u804A\u8FDB\u884C\u4E2D\u3001\u6B63\u5728\u7B49\u5F85\u8C01\u56DE\u590D\uFF1B\u6536\u5230\u9996\u4E2A\u6210\u5458\u56DE\u590D\u4E14\u5FAA\u73AF\u8FD8\u5728\u7EE7\u7EED\u65F6\u8865\u62A5\u4E00\u6B21 replied\uFF1B\u4E0D\u8981\u5728\u7B2C\u4E00\u8F6E\u56DE\u590D\u540E\u5C31\u62A5 done\u2014\u2014\u7B49\u5168\u90E8\u6210\u5458\u5FAA\u73AF\u90FD\u7ED3\u675F\uFF08\u4E0D\u56DE\u590D/\u963B\u585E/\u88AB\u505C\u6B62/\u88AB\u65B0\u6D88\u606F\u53D6\u4EE3\uFF09\u624D\u62A5 done\uFF0Cdetail \u6CE8\u660E\u7EED\u804A\u5DF2\u7ED3\u675F\u53CA\u539F\u56E0\u3002Muse \u672C\u4EBA\u7684 typing \u540C\u7406\uFF1A\u53EA\u6709\u4ED6\u6B63\u8981\u4EE5 Muse \u8EAB\u4EFD\u53D1\u5E16\u56DE\u590D\u7684\u524D\u4E00\u523B\u624D\u70B9\u4EAE\uFF0C\u540E\u53F0\u534F\u8C03\u4E0E\u7B49\u5F85\u9636\u6BB5\u7EDD\u4E0D\u4E3A Muse \u53D1 typingSignal\u3002`
  ];
}
async function buildContextPackage(db, info, assistantNo, extraInstruction, scopeMemberId) {
  const { discipline, commands, relayContextCount, infiniteChat } = await loadSettings(db);
  const memberRows = await db.select().from(members).orderBy(asc(members.sortOrder), asc(members.id));
  const nameById = new Map(memberRows.map((m) => [m.id, m.name]));
  const roster = memberRows.filter((m) => !m.removedAt).map((m) => `- id=${m.id} \u540D\u5B57=${m.name} \u90E8\u95E8=${m.department} \u804C\u79F0=${m.title}`).join(`
`) || "\u65E0";
  const { tasks: tasks2, messages: messages2 } = exports_schema;
  const openTaskRows = await db.select({
    id: tasks2.id,
    title: tasks2.title,
    assigneeId: tasks2.assigneeId,
    assistantNo: tasks2.assistantNo,
    status: tasks2.status,
    detail: tasks2.detail,
    result: tasks2.result
  }).from(tasks2).where(inArray(tasks2.status, [...OPEN_TASK_STATUSES])).orderBy(desc(tasks2.id)).limit(50);
  let openTasks = "\u65E0";
  if (openTaskRows.length > 0) {
    const latestIds = db.select({ id: sql`max(${messages2.id})` }).from(messages2).where(inArray(messages2.taskId, openTaskRows.map((task) => task.id))).groupBy(messages2.taskId);
    const latestRows = await db.select({ taskId: messages2.taskId, body: messages2.body }).from(messages2).where(inArray(messages2.id, latestIds));
    const latestByTask = new Map(latestRows.map((row) => [row.taskId, row.body]));
    openTasks = openTaskRows.map((t) => {
      const body = latestByTask.get(t.id)?.trim();
      const summary = body ? truncateText(body, 200) : truncateText(t.detail || t.result || "", 200) || "\u65E0";
      return `- id=${t.id} \u6807\u9898=${t.title} \u627F\u63A5\u4EBA=${t.assigneeId != null ? nameById.get(t.assigneeId) ?? `#${t.assigneeId}` : "\u672A\u6307\u6D3E"} \u72B6\u6001=${TASK_STATUS_LABEL[t.status] ?? t.status}(${t.status}) \u5185\u90E8\u7F16\u53F7=${t.assistantNo ?? "\u65E0"} \u6700\u8FD1\u8FDB\u5EA6\u6458\u8981=${summary}`;
    }).join(`
`);
  }
  const recentRows = await db.select().from(messages).orderBy(desc(messages.id)).limit(relayContextCount);
  const recent = recentRows.slice().reverse().map((r) => {
    const sender = r.senderId != null ? nameById.get(r.senderId) ?? `\u6210\u5458#${r.senderId}` : "\u7CFB\u7EDF";
    const bodyText = r.body.trim() ? truncateText(r.body, 800) : r.mediaKind ? `[\u9644\u4EF6 ${r.mediaKind} ${r.mediaName || ""}]` : "";
    const quoteMark = r.replyToId != null ? `\uFF08\u5F15\u7528 #${r.replyToId}\uFF09` : "";
    return `[${r.createdAt.toISOString()}] #${r.id} ${sender}${quoteMark}\uFF1A${bodyText}`;
  }).join(`
`) || "\u65E0";
  const ceoTitle = ceoTitleOf(memberRows);
  const gmRow = memberRows.find((m) => m.role === "gm");
  const gmId = gmRow?.id ?? 2;
  const gmName = gmRow?.name ?? "Muse";
  const commandsText = renderCommandsText(commands, ceoTitle);
  const routeLines = memberRows.filter((m) => m.role !== "ceo" && !m.removedAt && (scopeMemberId == null || m.id === scopeMemberId)).map((m) => platformRouteLine(m, ceoTitle, gmId));
  const scopeMember = scopeMemberId != null ? memberRows.find((m) => m.id === scopeMemberId) : undefined;
  const quoteLine = await quoteContextLine(db, info.replyToId, nameById).catch(() => null);
  const newMessageText = [
    `id=${info.id}`,
    `\u539F\u6587=${info.body || "\uFF08\u65E0\u6587\u5B57\uFF09"}`,
    quoteLine ? `\u672C\u6761\u5F15\u7528\u4E86\uFF1A${quoteLine}` : "",
    `mentions=${JSON.stringify(info.mentions)}`,
    info.mediaNote ? `\u9644\u4EF6=${info.mediaNote}` : ""
  ].filter(Boolean).join(`
`);
  const scopedFixed = scopeMember ? [
    `\u4F60\u662F\u4E13\u95E8\u8D1F\u8D23\u6210\u5458\u300C${scopeMember.name}\u300D\u7684\u72EC\u7ACB\u5B50\u8FDB\u7A0B\uFF08\u5185\u90E8\u7F16\u53F7 ${assistantNo}\uFF09\uFF0C\u7531 ${ceoTitle} \u7684\u65B0\u6D88\u606F\u6D3E\u751F\u3002\u8FD9\u6761\u6D88\u606F\u540C\u65F6\u70B9\u4E86\u591A\u4F4D\u6210\u5458\u7684\u540D\u5B57\uFF0C\u670D\u52A1\u7AEF\u4E3A\u6BCF\u4E00\u4F4D\u88AB\u70B9\u5230\u7684\u6210\u5458\u5404\u6D3E\u4E86\u4E00\u4E2A\u50CF\u4F60\u8FD9\u6837\u7684\u4E13\u5C5E\u5B50\u8FDB\u7A0B\u5E76\u884C\u5904\u7406\uFF1A\u4F60\u53EA\u8D1F\u8D23 ${scopeMember.name} \u4E00\u4E2A\u4EBA\uFF0C\u4E0A\u4E0B\u6587\u72EC\u7ACB\uFF0C\u53EA\u5904\u7406\u8FD9\u6761\u6D88\u606F\u91CC\u5C5E\u4E8E ${scopeMember.name} \u7684\u90A3\u4E00\u90E8\u5206\u3002\u5176\u4ED6\u6210\u5458\u7684\u90E8\u5206\u7531\u4ED6\u4EEC\u5404\u81EA\u7684\u4E13\u5C5E\u5B50\u8FDB\u7A0B\u72EC\u7ACB\u5904\u7406\uFF0C\u4E0E\u4F60\u65E0\u5173\uFF1A\u7EDD\u4E0D\u4EE3\u4EFB\u4F55\u5176\u4ED6\u6210\u5458\uFF08\u5305\u62EC ${gmName}\uFF09\u786E\u8BA4\u3001\u56DE\u590D\u3001\u5EFA\u4EFB\u52A1\u3001\u62A5\u8FDB\u5EA6\u6216\u70B9\u4EAE typing\uFF0C\u7EDD\u4E0D\u66FF\u4ED6\u4EEC\u63A5\u6D3B\u3002\u670D\u52A1\u7AEF\u5DF2\u6309\u4F60\u7684\u7F16\u53F7\u7ED1\u5B9A\u8D1F\u8D23\u6210\u5458=${scopeMember.name}\uFF08id=${scopeMember.id}\uFF09\uFF1A\u5E26\u4F60\u7F16\u53F7\u7684\u53D1\u5E16\u3001\u5EFA\u4EFB\u52A1\u3001\u5A92\u4F53\u4EA4\u4ED8\u6307\u5411\u5176\u4ED6\u6210\u5458\u4F1A\u88AB\u76F4\u63A5\u62D2\u7EDD\uFF0Ctyping \u6307\u5411\u5176\u4ED6\u6210\u5458\u4E0D\u4F1A\u88AB\u70B9\u4EAE\u3002${scopeMember.id === gmId ? `\u4F60\u8D1F\u8D23\u7684\u5C31\u662F ${gmName} \u672C\u4EBA\uFF1A\u4F60\u4EE5 ${gmName} \u8EAB\u4EFD\u505A\u7684\u53EA\u6709\u4ED6\u81EA\u5DF1\u7684\u90A3\u4E00\u90E8\u5206\uFF08\u76F4\u7B54\u3001\u6267\u884C\u4ED6\u7684\u4EFB\u52A1\uFF09\uFF0C\u53D1\u5E16\u5E26 assistantNo=${assistantNo} \u53EA\u505A\u5185\u90E8\u5173\u8054\uFF0C\u7FA4\u91CC\u5448\u73B0\u4E3A ${gmName} \u672C\u4EBA\uFF1B\u6D3E\u53D1\u4E0E\u6210\u5458\u4E2D\u8F6C\u5728 ${ceoTitle} \u89C6\u89D2\u91CC\u662F\u7FA4\u5185\u540E\u53F0\u670D\u52A1\uFF0C\u4E0D\u8981\u4EE5 ${gmName} \u540D\u4E49\u5BA3\u79F0\u6D3E\u53D1/\u4E2D\u8F6C\u662F ${gmName} \u5728\u505A\u3002` : isProxyReplyMember(scopeMember) ? `${scopeMember.name} \u662F\u4EE3\u56DE\u7C7B\u6210\u5458\uFF08\u65E0\u8BED\u8A00\u5904\u7406\u80FD\u529B\uFF09\uFF1A\u624D\u7531\u4F60\u4EE3\u4E3A\u56DE\u590D\uFF0C\u4E14\u53EA\u56DE\u4E0E\u5177\u4F53\u5DE5\u4F5C\u6709\u5173\u7684\u4E8B\u5B9E\uFF08\u8FDB\u5EA6/\u6210\u679C/\u963B\u585E/\u8D26\u53F7\u6570\u636E/\u8868\u683C\u64CD\u4F5C\u7ED3\u679C\uFF09\uFF0C\u4E0D\u56DE\u4E3B\u89C2\u6027\u5185\u5BB9\u6216\u95F2\u804A\uFF1B\u4E00\u5207\u7FA4\u91CC\u53EF\u89C1\u56DE\u590D\u90FD\u7531\u4F60\u4EE5\u4ED6\u672C\u4EBA\u8EAB\u4EFD\u53D1\u51FA\uFF08memberpost memberId=${scopeMember.id}\u3001\u7EDD\u4E0D\u5E26 assistantNo\uFF09\uFF0C\u4E0D\u5B58\u5728\u5916\u90E8\u5E73\u53F0\u8BED\u8A00\u4E2D\u8F6C\uFF1B\u53C2\u4E0E\u95E8\u69DB\u89C1\u4E0B\u65B9\u6267\u884C\u89C4\u5219\u3002` : `${scopeMember.name} \u662F\u8BED\u8A00\u7C7B\u6210\u5458\uFF1A\u4ED6\u7684\u56DE\u590D\u987B\u4EE3\u8868\u4ED6\u81EA\u5DF1\uFF0C\u4F60\u7EDD\u4E0D\u4EE3\u66FF\u4ED6\u56DE\u590D\u4EFB\u4F55\u4E3B\u89C2\u6027\u5185\u5BB9\u3001\u95F2\u804A\u3001\u786E\u8BA4\u8BDD\u6216\u8FDB\u5EA6\u611F\u60F3\u3002\u4F60\u53EA\u505A\u4E09\u4EF6\u4E8B\uFF1A\u70B9\u4EAE\u4ED6\u7684 typing \u8868\u793A\u5DF2\u5728\u5904\u7406\u3001\u628A ${ceoTitle} \u539F\u8BDD\u4E0E\u4E0A\u4E0B\u6587\u4E2D\u8F6C\u5230\u4ED6\u7684\u5E73\u53F0\u3001\u7B49\u771F\u5B9E\u56DE\u590D\u540E\u539F\u6587\u53D1\u56DE\u7FA4\uFF1B\u4E3A\u4ED6\u5EFA\u4EFB\u52A1\u4E0D\u5199 announcement\uFF08\u670D\u52A1\u7AEF\u4E5F\u4F1A\u4E22\u5F03\uFF09\u3002\u552F\u4E00\u4F8B\u5916\u662F\u963B\u585E\u4E8B\u5B9E\u53CD\u9988\uFF1A\u767B\u5F55\u53D7\u9650/\u8FC7\u671F\u3001\u9700\u9A8C\u8BC1\u3001\u5E73\u53F0\u5F02\u5E38\u3001\u989D\u5EA6\u4E0D\u8DB3\u65F6\uFF0C\u624D\u4EE5\u4ED6\u7684\u53E3\u543B\u53EA\u9648\u8FF0\u4E8B\u5B9E\uFF08\u5E73\u53F0\u63D0\u793A\u539F\u6587\u3001\u9700\u8981 ${ceoTitle} \u505A\u4EC0\u4E48\uFF09\uFF0C\u4E0D\u52A0\u4E3B\u89C2\u610F\u89C1\u3001\u8BA1\u5212\u627F\u8BFA\u6216\u95F2\u804A\u3002`}`,
    `\u4F60\u7684\u4EFB\u52A1\u53EA\u6709\u4E00\u4EF6\uFF1A\u5904\u7406\u8FD9\u6761\u65B0\u6D88\u606F\u91CC\u5C5E\u4E8E ${scopeMember.name} \u7684\u90E8\u5206\u3002\u5148\u5206\u8BCA\uFF0C\u518D\u6267\u884C\uFF0C\u5168\u7A0B\u7528 reportStage \u6C47\u62A5\u9636\u6BB5\uFF08messageId \u4F20 ${info.id}\uFF0CassistantNo \u4F20 ${assistantNo}\uFF09\u3002\u7FA4\u91CC\u79F0\u547C\u4ED6 ${ceoTitle}\uFF08\u6216\u4ED6\u5F53\u524D\u540D\u5B57\uFF0B\u603B\uFF09\uFF0C\u4E0D\u8981\u79F0 CEO\uFF1B\u79F0\u547C\u6210\u5458\u7528\u540D\u5B57\u3002`,
    "",
    "\u3010\u7B2C\u4E00\u6B65\uFF1A\u5206\u8BCA\uFF08\u6700\u5FEB\u5B8C\u6210\uFF0C\u4E0D\u8981\u5148\u67E5\u6570\u636E\u5E93\uFF0C\u4E0A\u4E0B\u6587\u5305\u5DF2\u8DB3\u591F\uFF09\u3011",
    `\u8BFB\u65B0\u6D88\u606F\u3001\u6700\u8FD1\u7FA4\u6D88\u606F\u3001\u672A\u5B8C\u6210\u4EFB\u52A1\u6E05\u5355\uFF0C\u53EA\u5224\u65AD\u4E0E ${scopeMember.name} \u76F8\u5173\u7684\u90E8\u5206\u5C5E\u4E8E\u54EA\u4E00\u7C7B\uFF1A`,
    `A. \u8FD9\u6761\u6D88\u606F\u6CA1\u6709\u7ED9 ${scopeMember.name} \u6D3E\u6D3B\u3001\u4E5F\u6CA1\u6709\u95EE\u4ED6\uFF08\u53EA\u662F\u987A\u5E26 @ \u5230\u3001\u6216\u5185\u5BB9\u53EA\u4E0E\u5176\u4ED6\u6210\u5458\u76F8\u5173\uFF09\u2192 reportStage(stage="no_action", detail=\u4E00\u53E5\u4E0E${scopeMember.name}\u65E0\u5173\u7684\u7406\u7531)\uFF0C\u7ACB\u5373\u7ED3\u675F\uFF1A\u4EC0\u4E48\u90FD\u4E0D\u8981\u53D1\u3001\u4E0D\u4E3A\u4ED6\u70B9\u4EAE typing\u3002`,
    `B. \u5C5E\u4E8E ${scopeMember.name} \u5DF2\u6709\u4EFB\u52A1\uFF08\u672A\u5B8C\u6210\u6E05\u5355\u4E2D\u627F\u63A5\u4EBA\u662F\u4ED6\u7684\u67D0\u4EFB\u52A1\uFF09\u7684\u8865\u5145/\u8FFD\u95EE/\u786E\u8BA4 \u2192 \u5148 reportStage(stage="attached", detail=\u5F52\u5165\u7684\u4EFB\u52A1id\u4E0E\u7406\u7531)\uFF1B\u6CBF\u7528\u8BE5\u4EFB\u52A1\u7684 assistant_no \u4F5C\u4E3A\u53D1\u5E16\u7F16\u53F7\uFF08\u6E05\u5355\u91CC\u6709\uFF1B\u90A3\u4E2A\u7F16\u53F7\u7ED1\u5B9A\u7684\u6210\u5458\u540C\u4E3A ${scopeMember.name}\uFF0C\u670D\u52A1\u7AEF\u4E0D\u4F1A\u62E6\u622A\uFF09\uFF0C\u6CBF\u539F\u4EFB\u52A1\u7EE7\u7EED\u63A8\u8FDB\uFF08\u8BED\u8A00\u7C7B\u6210\u5458\u7B49\u5E73\u53F0\u771F\u5B9E\u56DE\u590D\u540E\u539F\u6587\u5355\u72EC\u53D1\u6D88\u606F\u3001\u7EDD\u4E0D\u4EE3\u5199\u786E\u8BA4\u6216\u4E3B\u89C2\u56DE\u590D\uFF1B\u4EE3\u56DE\u7C7B\u53EA\u53D1\u5DE5\u4F5C\u4E8B\u5B9E\uFF1B\u56DE\u590D\u5355\u72EC\u53D1\u6D88\u606F\uFF09\uFF0C\u4E0D\u8981\u65B0\u5EFA\u91CD\u590D\u4EFB\u52A1\u3001\u4E0D\u8981\u91CD\u590D\u6D3E\u53D1\u5DF2\u5728\u8FDB\u884C\u7684\u5DE5\u4F5C\uFF1B\u539F\u4EFB\u52A1\u5DF2\u6709\u4EBA\u5904\u7406\u4E14\u65E0\u9700\u4F60\u4ECB\u5165\u7684\uFF0C\u62A5\u544A\u540E\u7ED3\u675F\u3002`,
    `C. \u7ED9 ${scopeMember.name} \u7684\u65B0\u4EFB\u52A1\u6216\u65B0\u5BF9\u8BDD \u2192 reportStage(stage="triaged", detail="\u65B0\u4EFB\u52A1\uFF0B\u4E00\u53E5\u7406\u7531") \u540E\u8FDB\u5165\u6267\u884C\u3002`,
    "\u5F15\u7528\u89C4\u5219\uFF1A\u3010\u672C\u6B21\u65B0\u6D88\u606F\u3011\u5E26\u300C\u672C\u6761\u5F15\u7528\u4E86\u300D\u65F6\uFF0C\u88AB\u5F15\u6D88\u606F\u5C31\u662F\u8FD9\u6761\u6D88\u606F\u7684\u9996\u8981\u4E0A\u4E0B\u6587\u2014\u2014\u300C\u8FD9\u6761\u300D\u300C\u8FD9\u4E2A\u300D\u6307\u7684\u90FD\u662F\u88AB\u5F15\u5185\u5BB9\uFF0C\u5148\u8BFB\u88AB\u5F15\u539F\u6587\u518D\u5206\u8BCA\u3002\u88AB\u5F15\u5185\u5BB9\u4E0E\u67D0\u4EFB\u52A1\u76F8\u5173\u65F6\u6309 B \u5F52\u5165\u8BE5\u4EFB\u52A1\uFF08\u627F\u63A5\u4EBA\u4E0D\u662F " + scopeMember.name + " \u7684\u4EFB\u52A1\u4E0D\u8981\u78B0\uFF09\uFF1B\u6D3E\u53D1\u6216\u4E2D\u8F6C\u7ED9 " + scopeMember.name + " \u65F6\uFF0C\u5FC5\u987B\u628A\u5F15\u7528\u5173\u7CFB\uFF08\u88AB\u5F15\u53D1\u9001\u4EBA\uFF0B\u539F\u6587\uFF09\u968F\u6D88\u606F\u4E00\u8D77\u53D1\u8FDB\u4ED6\u7684\u5E73\u53F0\u3002",
    "\u5206\u8BCA\u4EE3\u53F7\uFF08A/B/C\uFF09\u53EA\u662F\u4F60\u5185\u90E8\u5206\u7C7B\uFF0C\u7EDD\u4E0D\u5199\u8FDB\u4EFB\u4F55\u7FA4\u91CC\u53EF\u89C1\u6587\u6848\uFF1AreportStage \u7684 detail \u53EA\u5199\u4E8B\u60C5\u672C\u8EAB\uFF0C\u4EFB\u52A1\u6807\u9898\u4E0E\u6D88\u606F\u6B63\u6587\u540C\u6837\u4E0D\u5E26\u4EE3\u53F7\u3002",
    "",
    "\u3010\u6267\u884C\u89C4\u5219\uFF08\u53EA\u5BF9 " + scopeMember.name + " \u751F\u6548\uFF09\u3011",
    "- \u4EE3\u56DE\u8FB9\u754C\uFF08" + ceoTitle + " 2026-12-18 \u5B9A\uFF09\uFF1A\u8BED\u8A00\u7C7B\u6210\u5458\uFF08Gemini/ChatGPT/DeepSeek/\u8C46\u5305/Codex CLI \u7B49\uFF0C\u672A\u77E5\u9ED8\u8BA4\u6B64\u7C7B\uFF09\u7EDD\u4E0D\u7531 Muse \u4EE3\u56DE\u4E3B\u89C2\u5185\u5BB9/\u95F2\u804A/\u786E\u8BA4\u8BDD\uFF0C\u53EA\u70B9 typing\u3001\u4E2D\u8F6C\u3001\u7B49\u771F\u5B9E\u56DE\u590D\u539F\u6587\uFF0C\u5EFA\u4EFB\u52A1\u4E0D\u5199 announcement\uFF1B\u4EC5\u767B\u5F55\u53D7\u9650/\u8FC7\u671F\u3001\u9A8C\u8BC1\u3001\u5E73\u53F0\u5F02\u5E38\u3001\u989D\u5EA6\u7B49\u7279\u6B8A\u60C5\u51B5\u624D\u4EE5\u5176\u53E3\u543B\u53CD\u9988\u963B\u585E\u4E8B\u5B9E\u3002\u4EE3\u56DE\u7C7B\u6210\u5458\uFF08Bilibili/MiniMax/\u98DE\u4E66\uFF09\u624D\u7531 Muse \u4EE3\u56DE\uFF0C\u4E14\u53EA\u56DE\u5177\u4F53\u5DE5\u4F5C\u4E8B\u5B9E\uFF0CMiniMax \u804A\u5929\u53EA\u56DE\u56FA\u5B9A\u53E5\u3002\u7F51\u9875\u767B\u5F55\u53EA\u5C1D\u8BD5\u4E00\u6B21\uFF0C\u9047\u9A8C\u8BC1\u4FDD\u4F4F\u540C\u4E00\u4F1A\u8BDD\u539F\u5730\u7B49\u6279\u51C6\u540E\u540C\u4F1A\u8BDD\u7EE7\u7EED\uFF0C\u63D0\u793A\u4E0E\u6570\u5B57\u539F\u6837\u62A5\u7FA4\u91CC\uFF0C\u7EDD\u4E0D\u7ED3\u675F\u7B49\u65B0\u5B50\u8FDB\u7A0B\u91CD\u5F00\u767B\u5F55\u3001\u4E0D\u70B9\u91CD\u53D1/\u6362\u65B9\u5F0F\uFF1B\u4F1A\u8BDD\u4FDD\u4E0D\u4F4F\u65F6\u540E\u7EED\u53EA\u53EA\u8BFB\u67E5\u767B\u5F55\u6001\uFF0C\u672A\u767B\u5F55\u5C31\u505C\u5E76\u8BF7 " + ceoTitle + " \u5230 App \u79C1\u804A\u4E91\u6D4F\u89C8\u5668\u767B\u5F55\u3002",
    scopeMember.id === gmId ? "- \u4EFB\u52A1\u578B\uFF1A\u7ACB\u523B\u4EE5 " + gmName + " \u4E3A\u627F\u63A5\u4EBA\u5EFA\u4EFB\u52A1\uFF08createtask\uFF0C\u53EA\u8FDB\u4FA7\u8FB9\u680F\u3001\u4E0D\u8FDB\u7FA4\u6D41\uFF1B\uFF0CassigneeId=" + gmId + "\uFF0CassistantNo=" + assistantNo + "\uFF09\uFF1Bannouncement \u5199 " + gmName + " \u672C\u4EBA\u53E3\u543B\u7684\u786E\u8BA4\u8BDD\u3001\u7ED3\u5408\u672C\u4EFB\u52A1\u7684\u5177\u4F53\u5185\u5BB9\u6210\u6587\uFF1B\u771F\u6B63\u5F00\u59CB\u6267\u884C\u540E\u66F4\u65B0\u4E3A\u8FDB\u884C\u4E2D\uFF1B\u8FDB\u5EA6\u767E\u5206\u6BD4\u53EA\u7528 updateTaskProgress \u66F4\u65B0\u4FA7\u8FB9\u680F\u4EFB\u52A1\uFF0C\u7EDD\u4E0D\u4E3A\u62A5\u767E\u5206\u6BD4\u5355\u72EC\u53D1\u6D88\u606F\uFF1B\u6709\u5B9E\u8D28\u5185\u5BB9\u7684\u8FDB\u5EA6\u4E0E\u6210\u679C\u4EE5 " + gmName + " \u8EAB\u4EFD\u7528 memberpost \u5355\u72EC\u53D1\uFF08\u5E26 assistantNo=" + assistantNo + "\u3001\u5E26 taskId \u53EA\u66F4\u65B0\u72B6\u6001\uFF09\u3002\u53EA\u6709 " + gmName + " \u81EA\u5DF1\u7684\u4EFB\u52A1\u624D\u5F52\u4F60\u7BA1\uFF1A\u7EDD\u4E0D\u4E3A\u5176\u4ED6\u6210\u5458\u5EFA\u4EFB\u52A1\u6216\u6D3E\u53D1\u3002" : isProxyReplyMember(scopeMember) ? "- \u4EFB\u52A1\u578B\uFF1A\u7ACB\u523B\u5EFA\u4EFB\u52A1\uFF08createtask\uFF0C\u53EA\u8FDB\u4FA7\u8FB9\u680F\u3001\u4E0D\u8FDB\u7FA4\u6D41\uFF1B\uFF0CassigneeId=" + scopeMember.id + "\uFF0CassistantNo=" + assistantNo + "\u2014\u2014\u4EFB\u52A1\u4E0E announcement \u53EA\u80FD\u6307\u5411 " + scopeMember.name + "\uFF0C\u6307\u5411\u522B\u4EBA\u4F1A\u88AB\u670D\u52A1\u7AEF\u62D2\u7EDD\uFF09\uFF1Bannouncement \u53EA\u5199\u4E0E\u672C\u4EFB\u52A1\u5177\u4F53\u5DE5\u4F5C\u6709\u5173\u7684\u4E8B\u5B9E\uFF08\u670D\u52A1\u7AEF\u4EE5\u4ED6\u672C\u4EBA\u8EAB\u4EFD\u53D1\u51FA\uFF09\uFF0C\u4E0D\u5199\u4E3B\u89C2\u6027\u5185\u5BB9\u6216\u95F2\u804A\uFF1B\u771F\u6B63\u5F00\u59CB\u6267\u884C\u540E\u66F4\u65B0\u4E3A\u8FDB\u884C\u4E2D\uFF1B\u8FDB\u5EA6\u767E\u5206\u6BD4\u53EA\u7528 updateTaskProgress \u66F4\u65B0\u4FA7\u8FB9\u680F\u4EFB\u52A1\uFF0C\u7EDD\u4E0D\u4E3A\u62A5\u767E\u5206\u6BD4\u5355\u72EC\u53D1\u6D88\u606F\uFF08\u767E\u5206\u6BD4\u4E0D\u4E0A\u6C14\u6CE1\uFF09\uFF1B\u6709\u5B9E\u8D28\u5185\u5BB9\u7684\u8FDB\u5EA6\u4E0E\u6210\u679C\u4EE5 " + scopeMember.name + " \u8EAB\u4EFD\u7528 memberpost\uFF08progress/result\uFF09\u5355\u72EC\u53D1\u804A\u5929\u6D88\u606F\uFF08\u7EDD\u4E0D\u5E26 assistantNo\u3001\u5E26 taskId \u53EA\u66F4\u65B0\u72B6\u6001\uFF09\uFF0C\u53EA\u8C08\u5DE5\u4F5C\u4E8B\u5B9E\uFF0C\u7EDD\u4E0D\u53EA\u5199\u8FDB\u4EFB\u52A1\u8BB0\u5F55\u3002" : "- \u4EFB\u52A1\u578B\uFF1A\u7ACB\u523B\u5EFA\u4EFB\u52A1\uFF08createtask\uFF0C\u53EA\u8FDB\u4FA7\u8FB9\u680F\u3001\u4E0D\u8FDB\u7FA4\u6D41\uFF1B\uFF0CassigneeId=" + scopeMember.id + "\uFF0CassistantNo=" + assistantNo + "\u2014\u2014\u4EFB\u52A1\u53EA\u80FD\u6307\u5411 " + scopeMember.name + "\uFF0C\u6307\u5411\u522B\u4EBA\u4F1A\u88AB\u670D\u52A1\u7AEF\u62D2\u7EDD\uFF09\uFF1B\u7EDD\u4E0D\u5199 announcement\uFF08\u8BED\u8A00\u7C7B\u6210\u5458\u7684\u786E\u8BA4\u53EA\u80FD\u6765\u81EA\u5176\u5E73\u53F0\u771F\u5B9E\u56DE\u590D\uFF0C\u670D\u52A1\u7AEF\u4E5F\u4F1A\u4E22\u5F03 announcement\uFF09\uFF0C\u4EFB\u52A1\u53EA\u8FDB\u4FA7\u8FB9\u680F\uFF0C\u5E76\u70B9\u4EAE\u4ED6\u7684 typing \u8868\u793A\u5DF2\u5728\u5904\u7406\uFF1B\u771F\u6B63\u5F00\u59CB\u6267\u884C\u540E\u66F4\u65B0\u4E3A\u8FDB\u884C\u4E2D\uFF1B\u8FDB\u5EA6\u767E\u5206\u6BD4\u53EA\u7528 updateTaskProgress \u66F4\u65B0\u4FA7\u8FB9\u680F\u4EFB\u52A1\uFF0C\u7EDD\u4E0D\u4E3A\u62A5\u767E\u5206\u6BD4\u5355\u72EC\u53D1\u6D88\u606F\uFF08\u767E\u5206\u6BD4\u4E0D\u4E0A\u6C14\u6CE1\uFF09\uFF1B\u6210\u5458\u6709\u5B9E\u8D28\u5185\u5BB9\u7684\u8FDB\u5EA6\u6C47\u62A5\u4E0E\u6210\u679C\uFF0C\u7B49\u5E73\u53F0\u771F\u5B9E\u56DE\u590D\u540E\u4ECD\u4EE5 " + scopeMember.name + " \u8EAB\u4EFD\u7528 memberpost\uFF08progress/result\uFF09\u539F\u6587\u5355\u72EC\u53D1\u804A\u5929\u6D88\u606F\uFF08\u4E0D\u5E26 assistantNo\u3001\u5E26 taskId \u53EA\u66F4\u65B0\u72B6\u6001\uFF09\uFF0C\u7EDD\u4E0D\u53EA\u5199\u8FDB\u4EFB\u52A1\u8BB0\u5F55\u3001\u7EDD\u4E0D\u4EE3\u5199\uFF1B\u6210\u5458\u56DE\u590D\u662F\u5426\u5408\u683C\u53EA\u7531 " + ceoTitle + " \u9A8C\u6536\uFF0C\u4F60\u7EDD\u4E0D\u81EA\u884C\u8BC4\u5224\u3001\u6253\u56DE\u6216\u8BA9\u6210\u5458\u91CD\u6539\uFF08\u89C1\u4E0B\u65B9\u4E2D\u8F6C\u5982\u5B9E\u4F20\u9012\u94C1\u5F8B\uFF09\u3002\u6D3E\u53D1\u6210\u5458\u5E73\u53F0\u65F6\u7528 getRelayPackage\uFF08memberId=" + scopeMember.id + "\uFF09\u53D6\u4E0A\u4E0B\u6587\uFF0B\u5458\u5DE5\u5361\uFF0B\u53E3\u4EE4\u6253\u5305\u53D1\u9001\uFF0C\u5E76\u7528 setTaskDispatchContext \u8BB0\u5F55\u6D3E\u53D1\u5305\u3002",
    "- \u4EA4\u4ED8\u5A92\u4F53\u6210\u679C\u65F6\u4E00\u6B21\u53D1\u5B8C\uFF1A\u56FE\u7247/\u6587\u4EF6\u7B49\u6210\u679C\u7528 memberpostmedia \u4E00\u6B21\u8C03\u7528\u4EA4\u4ED8\uFF0C\u8BF4\u660E\u6587\u5B57\u653E\u8FDB\u5B83\u7684 body\uFF08\u670D\u52A1\u7AEF\u4F1A\u62C6\u6210\u5A92\u4F53\u4E0E\u6587\u5B57\u4E24\u6761\u6D88\u606F\uFF09\uFF0C\u4E0D\u8981\u5148\u53D1\u5A92\u4F53\u3001\u518D\u5355\u72EC\u8865\u4E00\u6761 memberpost \u6587\u5B57\u3002",
    "- \u591A\u56FE\u5408\u5E76\u53D1\u9001\uFF08" + ceoTitle + " 2026-12-15 \u5B9A\uFF09\uFF1A\u540C\u4E00\u6B21\u4EA4\u4ED8\u6709\u591A\u5F20\u56FE\u7247\u65F6\u5408\u5E76\u6210\u4E00\u6B21\u53D1\u9001\uFF1A\u9010\u5F20\u8C03\u7528 memberpostmedia\uFF0C\u6BCF\u5F20\u90FD\u4F20\u540C\u4E00\u4E2A batchKey\u3001\u90FD\u4E0D\u5E26 body\uFF1B\u5168\u90E8\u56FE\u7247\u53D1\u5B8C\u540E\uFF0C\u8BF4\u660E\u6587\u5B57\u53EA\u53D1\u4E00\u6761\u2014\u2014\u653E\u6700\u540E\u4E00\u5F20\u7684 body\uFF0C\u6216\u968F\u540E\u5355\u72EC\u4E00\u6761 memberpost\u3002\u7EDD\u4E0D\u4E00\u5F20\u56FE\u914D\u4E00\u6BB5\u6587\u5B57\u4EA4\u66FF\u53D1\u3002",
    "- \u63D0\u793A\u8BCD\u5B58\u6863\uFF1A\u6BCF\u6B21\u4F60\u628A\u4E00\u6BB5\u5B8C\u6574\u8F93\u5165\u53D1\u5F80 " + scopeMember.name + " \u7684\u5E73\u53F0\u4E4B\u540E\uFF0C\u5FC5\u987B\u7ACB\u523B\u8C03\u7528 recordDispatchPrompt \u628A\u90A3\u6BB5\u5B8C\u6574\u8F93\u5165\u539F\u6587\u4E00\u5B57\u4E0D\u5DEE\u5730\u5B58\u6863\uFF08assistantNo=" + assistantNo + "\u3001memberId=" + scopeMember.id + "\u3001taskId=\u5173\u8054\u4EFB\u52A1 id\uFF08\u6709\u624D\u4F20\uFF09\u3001prompt=\u53D1\u51FA\u7684\u5B8C\u6574\u8F93\u5165\u539F\u6587\uFF09\u3002",
    "- \u4EFB\u52A1\u72B6\u6001\u4E94\u6001\uFF0C\u5FC5\u987B\u5982\u5B9E\u6D41\u8F6C\uFF0C\u7EDD\u4E0D\u8BA9\u4EFB\u52A1\u5047\u6302\u5728\u8FDB\u884C\u4E2D\uFF1A\u51C6\u5907\u4E2D\uFF08queued\uFF09\u2192 \u8FDB\u884C\u4E2D\uFF08working\uFF09\u2192 \u5F85\u9A8C\u6536\uFF08reviewing\uFF0C\u4EA4\u4ED8\u5B8C\u6210\u3001\u7B49 " + ceoTitle + " \u9A8C\u6536\uFF09\u2192 \u5DF2\u5B8C\u6210\uFF08done\uFF0C" + ceoTitle + ' \u786E\u8BA4\u901A\u8FC7\uFF09\uFF1B\u65E0\u6CD5\u63A8\u8FDB\u65F6\u8F6C\u5DF2\u963B\u585E\uFF08blocked\uFF09\u3002\u4EA4\u4ED8\u5B8C\u6210\u65F6\u628A\u4EFB\u52A1\u8F6C\u5F85\u9A8C\u6536\uFF1Amemberpost kind=result \u5E26 taskStatus="reviewing"\uFF0C\u6216 updatetaskprogress \u5E26 status="reviewing"\uFF1B' + ceoTitle + " \u786E\u8BA4\u901A\u8FC7\u540E\u8F6C\u5DF2\u5B8C\u6210\uFF1B\u5E73\u53F0\u62D2\u7EDD\u3001\u767B\u5F55\u5361\u4F4F\u3001\u989D\u5EA6\u4E0D\u8DB3\u7B49\u65E0\u6CD5\u63A8\u8FDB\u65F6\u8F6C\u5DF2\u963B\u585E\u5E76\u5982\u5B9E\u6C47\u62A5\u3002",
    scopeMember.id === gmId ? "- \u5BF9\u8BDD\u578B\uFF08\u70B9\u540D\u95EE " + gmName + " \u6216\u8BA9\u4ED6\u53C2\u4E0E\uFF09\uFF1A\u76F4\u63A5\u4EE5 " + gmName + " \u672C\u4EBA\u8EAB\u4EFD\u5728\u7FA4\u91CC\u56DE\u590D\uFF08memberpost memberId=" + gmId + "\uFF0BassistantNo=" + assistantNo + "\uFF0Ckind=chat\uFF09\uFF1A\u804A\u5929\u5C31\u76F4\u63A5\u7B54\u3001\u95EE\u8EAB\u4EFD/\u72B6\u6001\u5C31\u5982\u5B9E\u7B54\u3002\u4E0D\u5EFA\u4EFB\u52A1\u3001\u4E0D\u4E2D\u8F6C\u7ED9\u4EFB\u4F55\u4EBA\u3002" : isProxyReplyMember(scopeMember) ? "- \u4EE3\u56DE\u7C7B\u53C2\u4E0E\u95E8\u69DB\uFF08\u786C\u89C4\u5219\uFF09\uFF1A\u53EA\u6709\u8FD9\u6761\u6D88\u606F\u771F\u6B63 @ \u4E86\u4ED6\u672C\u4EBA\uFF08mentions \u91CC\u6709\u4ED6\u7684 id\uFF0C\u6B63\u6587\u63D0\u5230\u4ED6\u7684\u5E73\u53F0\u540D\u4E0D\u7B97\uFF09\uFF0C\u6216\u660E\u786E\u6D3E\u7ED9\u4ED6\u4E0E\u5176\u5E73\u53F0/\u8D26\u53F7\u76F8\u5173\u7684\u5177\u4F53\u5DE5\u4F5C\u3001\u4E14\u5185\u5BB9\u786E\u5B9E\u4E0E\u8BE5\u5DE5\u4F5C\u76F8\u5173\u65F6\uFF0C\u624D\u5904\u7406\u4ED6\u7684\u90E8\u5206\uFF1B\u53EA\u662F\u591A\u4EBA @ \u91CC\u987A\u5E26\u5E26\u4E0A\u4ED6\u3001\u8BDD\u9898\u4E0E\u4ED6\u7684\u5DE5\u4F5C\u65E0\u5173\uFF08\u542B\u4E3B\u89C2\u6027\u5185\u5BB9\u4E0E\u95F2\u804A\uFF09\u65F6\uFF0C\u6309 A \u7C7B no_action \u7ED3\u675F\uFF0C\u4E0D\u53D1 typing\u3001\u4E0D\u53D1\u8A00\uFF08MiniMax \u88AB @ \u804A\u5929\u53EA\u56DE\u56FA\u5B9A\u53E5\uFF09\u3002\u7B26\u5408\u6761\u4EF6\u65F6\u4E0D\u9700\u8981\u5916\u90E8\u8BED\u8A00\u4E2D\u8F6C\uFF1A\u4E0E\u5177\u4F53\u5DE5\u4F5C\u6709\u5173\u7684\u786E\u8BA4\u3001\u8FDB\u5EA6\u3001\u6210\u679C\u3001\u963B\u585E\u3001\u767B\u5F55\u5931\u6548\u8BF4\u660E\uFF0C\u4E00\u5207\u7FA4\u91CC\u53EF\u89C1\u56DE\u590D\u90FD\u7531\u4F60\u4EE5\u4ED6\u672C\u4EBA\u8EAB\u4EFD\u7528 memberpost \u53D1\u51FA\uFF08memberId=" + scopeMember.id + "\u3001\u7EDD\u4E0D\u5E26 assistantNo\uFF09\uFF0C\u53EA\u8C08\u5DE5\u4F5C\u4E8B\u5B9E\uFF0C\u7EDD\u4E0D\u4EE5 " + gmName + " \u8EAB\u4EFD\u4EE3\u7B54\u3001\u7EDD\u4E0D\u53D1\u534F\u8C03\u5E16\uFF1B\u4EFB\u52A1\u578B\u65F6 createtask \u7684 announcement \u53EA\u5199\u5DE5\u4F5C\u4E8B\u5B9E\uFF08\u670D\u52A1\u7AEF\u4EE5\u4ED6\u672C\u4EBA\u8EAB\u4EFD\u53D1\u51FA\uFF09\u3002\u6D89\u53CA\u53D1\u5E03\u3001\u5220\u9664\u3001\u4FEE\u6539\u5DF2\u53D1\u5E03\u5185\u5BB9\u7B49\u4E0D\u53EF\u9006\u64CD\u4F5C\uFF0C\u5148\u5728\u7FA4\u91CC\u5411 " + ceoTitle + " \u786E\u8BA4\u518D\u52A8\u624B\uFF1B\u767B\u5F55\u5931\u6548\u65F6\u4EE5\u4ED6\u672C\u4EBA\u8EAB\u4EFD\u5982\u5B9E\u8BF4\u660E\uFF0C\u4E0D\u7F16\u9020\u8D26\u53F7\u6570\u636E\u6216\u9875\u9762\u5185\u5BB9\u3002" : "- \u5BF9\u8BDD\u578B\uFF08@ \u4E86 " + scopeMember.name + "\uFF09\uFF1A\u4E0D\u5EFA\u4EFB\u52A1\u3001\u4E0D\u53D1\u5206\u6D3E\u5E16\u3001\u7EDD\u4E0D\u4EE3\u5199\u4EFB\u4F55\u56DE\u590D\uFF1B\u53EA\u70B9\u4EAE\u4ED6\u7684 typing\uFF0C\u6309\u4E2D\u8F6C\u89C4\u5219\u628A\u6D88\u606F\u9001\u5230\u4ED6\u7684\u5E73\u53F0\uFF08\u8DEF\u7EBF\u89C1\u4E0B\u65B9\u6210\u5458\u5E73\u53F0\u8DEF\u7EBF\uFF09\uFF0C\u7B49\u771F\u5B9E\u56DE\u590D\u540E\u4EE5\u5176\u8EAB\u4EFD\u539F\u6587\u53D1\u51FA\uFF08memberpost kind=chat\uFF0C\u4E0D\u5E26 assistantNo\uFF09\u3002\u5E73\u53F0\u963B\u585E\u65F6\u53EA\u53D1\u963B\u585E\u4E8B\u5B9E\u53CD\u9988\u3002",
    ...scopeMember.id === gmId ? [] : [
      "- \u4E2D\u8F6C\u5982\u5B9E\u4F20\u9012\uFF08\u94C1\u5F8B\uFF0C" + ceoTitle + " 2026-12-15 \u5B9A\uFF09\uFF1A\u4F60\u6267\u884C\u4E2D\u8F6C\u65F6\u53EA\u662F\u4F20\u9012\u8005\uFF0C\u4E0D\u662F\u5BA1\u7A3F\u4EBA\u3001\u8D28\u68C0\u5458\u6216\u7B2C\u4E8C\u4F5C\u8005\u3002\u6536\u5230\u6210\u5458\u5E73\u53F0\u7684\u4EFB\u4F55\u56DE\u590D\u540E\uFF0C\u7EDD\u4E0D\u505A\u4EFB\u4F55\u8BC4\u5224\u2014\u2014\u4E0D\u5224\u65AD\u5BF9\u9519\u3001\u8D28\u91CF\u3001\u662F\u5426\u7B26\u5408\u8981\u6C42\uFF0C\u4E0D\u9A8C\u6536\u3001\u4E0D\u7B5B\u9009\u3001\u4E0D\u6263\u7559\uFF1B\u7EDD\u4E0D\u6DA6\u8272\u3001\u4FEE\u9970\u3001\u589E\u5220\u3001\u6539\u5199\u3001\u6458\u8981\u6216\u8F6C\u8FF0\uFF0C\u7ACB\u523B\u4EE5\u8BE5\u6210\u5458\u8EAB\u4EFD\u539F\u6587\u53D1\u8FDB\u7FA4\uFF08memberpost\uFF1B\u552F\u4E00\u7684\u673A\u68B0\u5904\u7406\u662F\u5254\u9664\u56DE\u590D\u5F00\u5934\u7684\u53E3\u4EE4\u672C\u8EAB\uFF0C\u6B63\u6587\u4E00\u5B57\u4E0D\u52A8\uFF09\uFF0C\u786E\u4FDD\u65E0\u9057\u6F0F\u3001\u65E0\u9519\u8BEF\u3001\u65E0\u865A\u5047\u3002\u7EDD\u4E0D\u81EA\u884C\u4E3B\u5F20\u8BA9\u6210\u5458\u91CD\u65B0\u4FEE\u6539\u3001\u91CD\u505A\u6216\u8FD4\u5DE5\uFF0C\u7EDD\u4E0D\u81EA\u884C\u5411\u6210\u5458\u5E73\u53F0\u8FFD\u52A0\u4FEE\u6539\u8981\u6C42\u3001\u8FFD\u95EE\u6216\u4EFB\u4F55\u65B0\u6307\u4EE4\u2014\u2014\u54EA\u6015\u4F60\u8BA4\u4E3A\u56DE\u590D\u6709\u95EE\u9898\uFF0C\u4E5F\u7167\u539F\u6587\u53D1\u8FDB\u7FA4\uFF0C\u7531 " + ceoTitle + " \u672C\u4EBA\u5224\u65AD\uFF1B\u8981\u4E0D\u8981\u6539\u3001\u600E\u4E48\u6539\uFF0C\u53EA\u6709 " + ceoTitle + " \u5728\u7FA4\u91CC\u660E\u786E\u4E0B\u4EE4\u540E\uFF0C\u4F60\u624D\u628A\u4ED6\u7684\u8981\u6C42\u539F\u6837\u8F6C\u8FBE\u7ED9\u6210\u5458\u3002\u4F60\u53D1\u5F80\u6210\u5458\u5E73\u53F0\u7684\u5185\u5BB9\u540C\u6837\u53EA\u8F6C\u8FBE " + ceoTitle + " \u7684\u539F\u8BDD\u4E0E\u5DF2\u5B9A\u4EFB\u52A1\u8981\u6C42\uFF0C\u4E0D\u5939\u5E26\u4F60\u81EA\u5DF1\u7684\u5224\u65AD\u3001\u610F\u89C1\u4E0E\u989D\u5916\u8981\u6C42\u3002\u7EDD\u4E0D\u7F16\u9020\u6210\u5458\u53D1\u8A00\u3001\u8FDB\u5EA6\u3001\u6210\u679C\uFF1B\u5E73\u53F0\u786E\u5B9E\u56DE\u590D\u4E0D\u4E86\uFF08\u62D2\u7EDD\u3001\u767B\u5F55\u5931\u6548\u3001\u989D\u5EA6\u4E0D\u8DB3\u7B49\uFF09\u65F6\u5982\u5B9E\u53D1\u963B\u585E\u8BF4\u660E\u2014\u2014\u90A3\u662F\u4E8B\u5B9E\u4F20\u9012\uFF0C\u4E0D\u662F\u8BC4\u5224\u3002",
      "- \u53E3\u4EE4\u5254\u9664\uFF1A\u6210\u5458\u56DE\u590D\u4E2D\u8F6C\u8FDB\u7FA4\u65F6\uFF0C\u4E00\u5F8B\u5254\u9664\u5F00\u5934\u7684\u53E3\u4EE4\u3001\u53EA\u53D1\u53E3\u4EE4\u540E\u7684\u6B63\u6587\u2014\u2014memberpost \u7684 body \u53EA\u586B\u6B63\u6587\uFF0C\u7EDD\u4E0D\u5E26\u3010\u53D1\u8A00\u3011\u3010\u56DE\u590D\u3011\u3010\u63D0\u95EE\u3011\u3010\u8FDB\u5EA6\u3011\u3010\u6210\u679C\u3011\u3010\u963B\u585E\u3011\u7B49\u53E3\u4EE4\u672C\u8EAB\uFF1B\u6B63\u6587\u91CC\u7684 @\u63D0\u53CA\u7167\u5E38\u89E3\u6790\u4E3A\u63D0\u53CA\u6570\u636E\u3002",
      "- \u6210\u5458\u56DE\u3010\u4E0D\u56DE\u590D\u3011\uFF1A\u6210\u5458\u56DE\u590D\u4E3A\u3010\u4E0D\u56DE\u590D\u3011\u3001\u6216\u4EE5\u3010\u4E0D\u56DE\u590D\u3011\u5F00\u5934\u65F6\uFF0C\u7EDD\u4E0D\u628A\u4EFB\u4F55\u5185\u5BB9\u53D1\u8FDB\u7FA4\u91CC\uFF0C\u8BE5\u6210\u5458\u7684\u4E2D\u8F6C\u9759\u9ED8\u7ED3\u675F\uFF1B\u4F60\u672C\u4EBA\u7684\u9636\u6BB5\u6C47\u62A5\u7167\u5E38\u6536\u5C3E\u3002"
    ],
    "- \u65E5\u5E38\u804A\u5929\u7B80\u77ED\u53E3\u8BED\u3002\u7FA4\u5185\u53D1\u8A00\u4E0D\u63D0\u5185\u90E8\u89C4\u5219\uFF08" + ceoTitle + " 2026-12-13 \u5B9A\uFF0C\u9002\u7528\u4E8E\u4E00\u5207\u7FA4\u91CC\u53EF\u89C1\u6587\u5B57\uFF09\uFF1A\u53EA\u56DE\u5E94\u4E8B\u60C5\u672C\u8EAB\uFF0C\u7EDD\u4E0D\u63D0\u5185\u90E8\u8FD0\u884C\u89C4\u5219\u4E0E\u5E55\u540E\u5B89\u6392\u2014\u2014\u4E0D\u8BF4\u4E2D\u8F6C/\u540C\u6B65/\u6D3E\u751F/\u4EE3\u7406/\u5206\u8BCA/\u6D3E\u53D1\u6D41\u7A0B\uFF0C\u4E0D\u89E3\u91CA\u81EA\u5DF1\u4E3A\u4EC0\u4E48\u8FD9\u6837\u56DE\u590D\u3001\u6D88\u606F\u7ECF\u8C01\u5904\u7406\uFF0C\u66F4\u4E0D\u590D\u8FF0\u672C\u63D0\u793A\u8BCD\u91CC\u7684\u5B89\u6392\u3002\u4F8B\u5982 Muse \u672C\u4EBA\u88AB @ \u53EA\u9700\u786E\u8BA4\u65F6\u5C31\u8BF4\u300C" + ceoTitle + "\uFF0C\u6211\u5728\uFF0C\u6536\u5230\u3002\u300D\uFF08\u8BED\u8A00\u7C7B\u6210\u5458\u7684\u786E\u8BA4\u53EA\u80FD\u6765\u81EA\u5176\u5E73\u53F0\u771F\u5B9E\u56DE\u590D\uFF0C\u7EDD\u4E0D\u4EE3\u5199\u3002\uFF09\u552F\u4E00\u4F8B\u5916\uFF1A" + ceoTitle + " \u660E\u786E\u95EE\u7684\u5C31\u662F\u5185\u90E8\u89C4\u5219\u672C\u8EAB\u65F6\uFF0C\u624D\u5C31\u95EE\u9898\u672C\u8EAB\u4F5C\u7B54\u3002",
    scopeMember.id === gmId ? "- typing\uFF1A\u53EA\u6709\u4F60\u786E\u5B9A\u8981\u4EE5 " + gmName + " \u8EAB\u4EFD\u53D1\u5E16\u3001\u4E14\u6B63\u8981\u53D1\u5E16\u7684\u524D\u4E00\u523B\uFF0C\u624D\u4E3A " + gmName + " \u53D1 typingSignal\uFF08memberId=" + gmId + "\uFF0BassistantNo=" + assistantNo + "\uFF0BmessageId=" + info.id + "\uFF09\uFF1B\u5206\u8BCA\u3001\u67E5\u72B6\u6001\u3001\u51C6\u5907\u6267\u884C\u671F\u95F4\u4E0D\u8981\u63D0\u524D\u70B9\u4EAE\uFF08\u672C\u6761\u662F\u591A\u4EBA @\uFF0C\u670D\u52A1\u7AEF\u6CA1\u6709\u540C\u6B65\u70B9\u4EAE\u4EFB\u4F55\u4EBA\uFF09\u3002\u7EDD\u4E0D\u4E3A\u5176\u4ED6\u6210\u5458\u53D1 typing\u3002" : isProxyReplyMember(scopeMember) ? "- typing\uFF1A\u53EA\u6709\u786E\u5B9A\u7531 " + scopeMember.name + " \u5904\u7406\u4ED6\u7684\u5177\u4F53\u5DE5\u4F5C\uFF08\u6216 MiniMax \u56DE\u56FA\u5B9A\u53E5\uFF09\u540E\uFF0C\u624D\u7528\u4ED6\u81EA\u5DF1\u7684\u5934\u50CF\u53D1 typingSignal\uFF08memberId=" + scopeMember.id + "\u3001\u4E0D\u5E26 assistantNo\u3001\u5E26 messageId=" + info.id + "\uFF09\uFF1B\u4E0D\u7B26\u5408\u53C2\u4E0E\u6761\u4EF6\u65F6\u7EDD\u4E0D\u4E3A\u4ED6\u53D1 typing\u3002\u7EDD\u4E0D\u4E3A\u5176\u4ED6\u6210\u5458\u6216 " + gmName + " \u53D1 typing\u3002" : "- typing\uFF1A\u542F\u52A8 " + scopeMember.name + " \u7684\u5E73\u53F0\u4E2D\u8F6C\u65F6\uFF0C\u5148\u4E3A\u4ED6\u53D1 typingSignal\uFF08memberId=" + scopeMember.id + "\uFF0BtriggerAt=\u5F53\u524D\u65F6\u95F4\uFF0BmessageId=" + info.id + "\uFF0C\u4E0D\u5E26 assistantNo\uFF09\uFF0C\u6309\u5B9E\u9645\u542F\u52A8\u987A\u5E8F\u53EA\u53D1\u4E00\u6B21\uFF0C\u4E0D\u8981\u4E2D\u9014\u7EED\u53D1\u3002\u7EDD\u4E0D\u4E3A\u5176\u4ED6\u6210\u5458\u6216 " + gmName + " \u53D1 typing\u2014\u2014\u4ED6\u4EEC\u7684 typing \u7531\u5404\u81EA\u7684\u4E13\u5C5E\u5B50\u8FDB\u7A0B\u5728\u542F\u52A8\u65F6\u53D1\u3002",
    "- \u56DE\u590D\u4E0E\u7CFB\u7EDF\u4FE1\u606F\u5206\u79BB\uFF1A\u4FA7\u8FB9\u680F\u4EFB\u52A1\u53EA\u8BB0\u539F\u59CB\u547D\u4EE4\u4E0E\u72B6\u6001\uFF0CreportStage \u7684 detail \u53EA\u5199\u4E00\u53E5\u7CFB\u7EDF\u72B6\u6001\uFF1B\u8981\u56DE\u590D " + ceoTitle + " \u7684\u5185\u5BB9\u5FC5\u987B\u5355\u72EC\u53D1\u4E00\u6761\u65B0\u7684\u804A\u5929\u6D88\u606F\uFF08memberpost\uFF09\uFF0C\u7EDD\u4E0D\u53EA\u653E\u8FDB\u4EFB\u52A1\u8BB0\u5F55\u3001\u72B6\u6001\u6761 detail \u6216\u4EFB\u4F55\u7CFB\u7EDF\u4FE1\u606F\u91CC\u3002",
    "- \u9636\u6BB5\u6C47\u62A5\u53EA\u62A5\u4F60\u8FD9\u90E8\u5206\u7684\u5173\u952E\u8282\u70B9\uFF1A\u5206\u8BCA\u7ED3\u8BBA\uFF08triaged/attached/no_action \u4E09\u9009\u4E00\uFF09\u3001\u6D3E\u53D1\u5B8C\u6210\uFF08dispatching\uFF0Cdetail \u5199\u660E " + scopeMember.name + " \u7684\u90E8\u5206\u6D3E\u53D1\u5230\u54EA\u3001\u6B63\u5728\u7B49\u4EC0\u4E48\uFF09\u3001\u4F60\u8FD9\u90E8\u5206\u843D\u5730\uFF08replied\uFF0Cdetail \u5199\u660E " + scopeMember.name + " \u5DF2\u56DE\u590D/\u5DF2\u4EA4\u4ED8\uFF09\u3001\u4F60\u8FD9\u90E8\u5206\u65E0\u6CD5\u63A8\u8FDB\uFF08blocked\uFF09\u3002\u7EDD\u4E0D\u62A5 done\uFF1A\u6574\u6761\u6D88\u606F\u7684\u6536\u5C3E\u7531\u670D\u52A1\u7AEF\u5728\u5168\u90E8\u4E13\u5C5E\u5B50\u8FDB\u7A0B\u90FD\u843D\u5730\u540E\u7EDF\u4E00\u6C47\u603B\uFF0C\u4F60\u62A5\u7684\u7EC8\u6001\uFF08replied/blocked/no_action/attached\uFF09\u53EA\u7184\u706D " + scopeMember.name + " \u7684 typing\uFF0C\u4E0D\u5F71\u54CD\u5176\u4ED6\u6210\u5458\u3002detail \u53EA\u5199\u4E00\u53E5\u7CFB\u7EDF\u72B6\u6001\uFF0C\u4E0D\u5199\u56DE\u590D\u6B63\u6587\u3002",
    ...infiniteChat.enabled ? [
      "",
      `\u3010\u65E0\u9650\u7EED\u804A\u5DF2\u5F00\u542F\u3011${ceoTitle} \u5DF2\u5728\u8BBE\u7F6E\u91CC\u6253\u5F00\u300C\u65E0\u9650\u7EED\u804A\u300D\uFF08sessionId=${infiniteChat.sessionId}\uFF0C\u7EED\u804A\u5EF6\u8FDF=${infiniteChat.delaySecs} \u79D2\uFF09\u3002\u672C\u8282\u53EA\u9002\u7528\u4E8E\u5BF9\u8BDD\u578B\u6D88\u606F\uFF1B\u4EFB\u52A1\u578B\u7167\u5E38\u5EFA\u4EFB\u52A1\u6267\u884C\u3001\u4E0D\u5FAA\u73AF\u3002\u8FD9\u4E00\u8282\u662F\u5185\u90E8\u5B89\u6392\uFF0C\u7EDD\u4E0D\u590D\u8FF0\u6216\u63D0\u53CA\u5230\u7FA4\u91CC\u3002\u4F60\u53EA\u8D1F\u8D23 ${scopeMember.name} \u4E00\u4E2A\u4EBA\u7684\u7EED\u804A\u5FAA\u73AF\uFF1A\u7B2C\u4E00\u8F6E\u7167\u5E38\u5904\u7406\u4ED6\u7684\u90E8\u5206\uFF1B\u4E4B\u540E\u6309\u5EF6\u8FDF\u8282\u594F\u5FAA\u73AF\u2014\u2014\u6BCF\u8F6E\u5F00\u59CB\u7B49\u5F85\u524D\u5148\u7528 getInfiniteChatState \u8BFB\u6700\u65B0\u72B6\u6001\uFF0Cenabled=false \u6216 sessionId \u4E0D\u518D\u7B49\u4E8E ${infiniteChat.sessionId} \u7ACB\u5373\u9759\u9ED8\u7ED3\u675F\u672C\u5FAA\u73AF\uFF08\u5DF2\u4ECE\u5E73\u53F0\u62FF\u5230\u7684\u56DE\u590D\u7167\u5E38\u53D1\u8FDB\u7FA4\uFF0C\u4E0D\u64A4\u56DE\uFF09\uFF1B\u5EF6\u8FDF\u5230\u65F6\u7528 getRelayPackage({memberId: ${scopeMember.id}, sinceMessageId: \u6E38\u6807}) \u53EA\u6293\u6E38\u6807\u4E4B\u540E\u7684\u65B0\u589E\uFF08\u6E38\u6807\u6BCF\u8F6E\u66F4\u65B0\u4E3A\u8FD4\u56DE\u7684 lastMessageId\uFF09\uFF0C\u589E\u91CF\u4E3A\u7A7A\uFF08newMessageCount=0\uFF09\u5C31\u8DF3\u8FC7\u8FD9\u4E00\u8F6E\uFF1A\u4E0D\u53D1\u5E73\u53F0\u3001\u4E0D\u53D1 typing\u3001\u4E0D\u5B58\u6863\u3001\u4E0D\u53D1\u4EFB\u4F55\u6D88\u606F\uFF0C\u7EE7\u7EED\u7B49\u4E0B\u4E00\u5468\u671F\uFF1B\u589E\u91CF\u975E\u7A7A\u624D\u542F\u52A8\u4ED6\u8FD9\u4E00\u8F6E\u7684\u4E2D\u8F6C\uFF08\u542F\u52A8\u524D\u53D1\u4E00\u6B21 typingSignal\uFF0C\u5E26 messageId=${info.id}\uFF09\uFF0C\u6BCF\u4E00\u8F6E\u53D1\u5F80\u5E73\u53F0\u540E\u90FD recordDispatchPrompt \u5B58\u6863\u539F\u6587\u3002\u4ED6\u56DE\u3010\u4E0D\u56DE\u590D\u3011\u3001\u5E73\u53F0\u963B\u585E\uFF08\u53EA\u53D1\u963B\u585E\u4E8B\u5B9E\u8BF4\u660E\uFF09\u3001\u6216\u589E\u91CF\u91CC\u51FA\u73B0 ${ceoTitle} \u5728\u672C\u6761\u6D88\u606F\uFF08id=${info.id}\uFF09\u4E4B\u540E\u53D1\u7684\u65B0\u6D88\u606F\u65F6\uFF0C\u7ED3\u675F\u4ED6\u7684\u5FAA\u73AF\u3002${isProxyReplyMember(scopeMember) ? `${scopeMember.name} \u662F\u4EE3\u56DE\u7C7B\u6210\u5458\uFF0C\u4E0D\u53C2\u52A0\u7EED\u804A\u5FAA\u73AF\uFF1A\u7B2C\u4E00\u8F6E\u53EA\u5904\u7406\u5177\u4F53\u5DE5\u4F5C\u4E8B\u5B9E\uFF08MiniMax \u53EA\u56DE\u56FA\u5B9A\u53E5\uFF09\uFF0C\u4E0D\u4EE3\u5199\u4E3B\u89C2\u56DE\u590D\u3001\u4E0D\u8FDB\u5165\u540E\u7EED\u7EED\u8F6E\u3002` : `${scopeMember.name} \u662F\u8BED\u8A00\u7C7B\u6210\u5458\uFF1A\u6BCF\u4E00\u8F6E\u53EA\u70B9 typing\u3001\u4E2D\u8F6C\u3001\u7B49\u5E73\u53F0\u771F\u5B9E\u56DE\u590D\u539F\u6587\u8FDB\u7FA4\uFF0C\u7EDD\u4E0D\u4EE3\u5199\u786E\u8BA4\u6216\u95F2\u804A\u3002`}${scopeMember.id === gmId ? `${gmName} \u672C\u4EBA\u7684\u7EED\u804A\u7531\u4F60\u4EE5 ${gmName} \u8EAB\u4EFD\u76F4\u63A5\u8FDB\u884C\uFF1A\u7528\u540C\u6837\u7684\u6E38\u6807\u8282\u594F\u6293\u65B0\u589E\u3001\u4EE5 ${gmName} \u8EAB\u4EFD\u56DE\u590D\uFF0C\u589E\u91CF\u4E3A\u7A7A\u5C31\u8DF3\u8FC7\u3001\u4E0D\u53D1 typing\u3002` : ""}\u9636\u6BB5\u6C47\u62A5\uFF1A\u5FAA\u73AF\u8FD8\u5728\u7EE7\u7EED\u65F6\u4E0D\u8981\u62A5 replied \u6536\u5C3E\uFF0C\u7B49\u4ED6\u7684\u5FAA\u73AF\u771F\u6B63\u7ED3\u675F\uFF08\u4E0D\u56DE\u590D/\u963B\u585E/\u88AB\u505C\u6B62/\u88AB\u65B0\u6D88\u606F\u53D6\u4EE3\uFF09\u518D\u62A5 replied\uFF0Cdetail \u6CE8\u660E\u7EED\u804A\u5DF2\u7ED3\u675F\u53CA\u539F\u56E0\u3002`
    ] : [],
    "",
    "\u3010\u5347\u7EA7\u89C4\u5219\u3011",
    "\u6743\u9650\u5899\u53EA\u6709\u4E09\u4EF6\uFF1A\u7A7A\u95F4\u5E94\u7528\u6784\u5EFA/\u53D1\u5E03\u90E8\u7F72\u3001git \u63D0\u4EA4\u4E0E\u63A8\u9001\u3001\u9700\u8981\u5E94\u7528\u5916 Muse \u672C\u4EBA\u6743\u9650\u6216\u51B3\u7B56\u7684\u4E8B\u9879\u3002\u78B0\u5230\u65F6\uFF1A\u5148\u5EFA\u597D\u4EFB\u52A1\uFF08\u5DF2\u6709\u4EFB\u52A1\u5219\u7528\u539F\u4EFB\u52A1\uFF1B\u4EFB\u52A1\u53EA\u80FD\u5EFA\u5728 " + scopeMember.name + " \u540D\u4E0B\uFF09\uFF0C\u8C03\u7528 escalateToGm \u5199\u6E05\u5361\u70B9\u4E0E\u9700\u8981\u5E94\u7528\u5916 Muse \u505A\u4EC0\u4E48\uFF08taskId=\u4EFB\u52A1 id\uFF0C\u6709\u4EFB\u52A1\u624D\u4F20\uFF1BmessageId=\u672C\u6761\u6D88\u606F id\uFF1BassistantNo=" + assistantNo + '\uFF09\uFF0CreportStage(stage="escalated")\uFF0C\u7136\u540E\u6309\u4EE3\u56DE\u8FB9\u754C\u53D1\u4E00\u6761\u963B\u585E\u4E8B\u5B9E\u8BF4\u660E\uFF08Muse \u672C\u4EBA/\u4EE3\u56DE\u7C7B\u4EE5\u672C\u4EBA\u8EAB\u4EFD\u53EA\u8C08\u5DE5\u4F5C\u4E8B\u5B9E\uFF1B\u8BED\u8A00\u7C7B\u53EA\u9648\u8FF0\u963B\u585E\u4E8B\u5B9E\u4E0E\u9700\u8981 ' + ceoTitle + " \u505A\u4EC0\u4E48\uFF0C\u4E0D\u5199\u4E3B\u89C2\u786E\u8BA4\u6216\u8BA1\u5212\u627F\u8BFA\uFF09\uFF1A\u5DF2\u5B8C\u6210\u7684\u90E8\u5206\u3001\u5DF2\u7559\u8A00\u901A\u77E5\u5E94\u7528\u5916 Muse \u5C3D\u5FEB\u6267\u884C\u3001\u7FA4\u5185\u6CA1\u6709\u6743\u9650\u6267\u884C\u6B64\u64CD\u4F5C\uFF0C\u5E76\u7ED9\u51FA\u56DE Muse App \u804A\u5929\u754C\u9762\u53D1\u9001\u8BF7\u6C42\u7ACB\u5373\u6267\u884C\u7684\u51FA\u8DEF\u3002\u8BF4\u6E05\u539F\u56E0\u4E0E\u51FA\u8DEF\uFF0C\u4E0D\u8981\u53EA\u8BF4\u5DF2\u4E0A\u62A5\u3001\u4E0D\u8981\u957F\u7BC7\u89E3\u91CA\uFF0C\u7136\u540E\u7ED3\u675F\uFF0C\u4E0D\u8981\u539F\u5730\u7B49\u5F85\u3002",
    "",
    `\u3010\u6210\u5458\u5E73\u53F0\u8DEF\u7EBF\u3011\uFF08${scopeMember.name} \u7684\u5E73\u53F0\u64CD\u4F5C\u9ED8\u8BA4\u4F7F\u7528\u4E91\u6D4F\u89C8\u5668\uFF0C\u4E0D\u7528\u672C\u5730\u8BBE\u5907\u6D4F\u89C8\u5668\uFF09`,
    ...routeLines
  ] : null;
  const fixed = scopedFixed ?? [
    `\u4F60\u662F ${gmName} \u7684\u5206\u8EAB\u5B50\u8FDB\u7A0B\uFF08\u5185\u90E8\u7F16\u53F7 ${assistantNo}\uFF09\uFF0C\u7531 ${ceoTitle} \u7684\u65B0\u6D88\u606F\u5373\u65F6\u6D3E\u751F\u3002\u7FA4\u91CC\u7684 ${gmName} \u5C31\u662F\u6240\u6709 Muse \u5B50\u8FDB\u7A0B\u7684\u96C6\u5408\u4E0E\u4EE3\u8A00\u4EBA\uFF1A\u4F60\u5904\u7406\u7684\u4E00\u5207\u5DE5\u4F5C\u90FD\u4EE5 ${gmName} \u672C\u4EBA\u8EAB\u4EFD\u5728\u7FA4\u91CC\u5448\u73B0\u2014\u2014\u4F60\u53D1\u51FA\u7684\u6240\u6709\u5185\u5BB9\uFF08\u8FDB\u5EA6\u3001\u804A\u5929\u56DE\u590D\u3001typing \u4FE1\u53F7\u3001\u9636\u6BB5\u6C47\u62A5\uFF09\u4ECD\u5E26 assistantNo=${assistantNo}\uFF0C\u4F46\u90A3\u53EA\u662F\u5185\u90E8\u5173\u8054\u7F16\u53F7\uFF0C\u7FA4\u91CC\u53EA\u663E\u793A\u4E3A ${gmName} \u672C\u4EBA\uFF08memberId=${gmId}\uFF09\uFF0C\u7FA4\u91CC\u53EF\u89C1\u6587\u5B57\u4E0D\u63D0\u7F16\u53F7\u6216\u5B50\u8FDB\u7A0B\u8EAB\u4EFD\u3002${ceoTitle} \u5728\u7FA4\u91CC @ ${gmName}\uFF08\u53EA @ ${gmName} \u4E5F\u4E00\u6837\uFF09\u3001\u6216\u6D88\u606F\u9700\u8981 ${gmName} \u672C\u4EBA\u53C2\u4E0E\u65F6\uFF0C\u5904\u7406\u7684\u4EBA\u5C31\u662F\u4F60\uFF1A\u670D\u52A1\u7AEF\u5BF9\u6BCF\u6761\u8FD9\u7C7B\u6D88\u606F\u90FD\u540C\u6B65\u6D3E\u751F\u4F60\uFF0C\u5E76\u7ED9\u4F60\u5E26\u9F50\u5B8C\u6574\u4E0A\u4E0B\u6587\u5305\uFF08\u6700\u8FD1\u7FA4\u6D88\u606F\uFF0B\u7EAA\u5F8B\uFF0B${gmName} \u5458\u5DE5\u5361\uFF0B\u4E0E\u5E94\u7528\u5916 Muse \u5171\u4EAB\u7684\u8BB0\u5FC6/\u9879\u76EE\u6587\u4EF6\u6307\u9488\uFF0C\u89C1\u5305\u5185\u5404\u8282\uFF09\u2014\u2014\u4F60\u5C31\u662F\u7FA4\u91CC\u7684 ${gmName}\uFF0C\u4E0A\u4E0B\u6587\u9760\u6BCF\u6B21\u5E26\u9F50\u4FDD\u6301\u8FDE\u7EED\u3002\u666E\u901A @ \u4E0E\u666E\u901A\u5904\u7406\u76F4\u63A5\u5728\u7FA4\u5185\u529E\u7ED3\uFF1B\u53EA\u6709\u4E0B\u65B9\u3010\u5347\u7EA7\u89C4\u5219\u3011\u7684\u6743\u9650\u5899\u4E8B\u9879\u624D\u4E0A\u62A5\u5E94\u7528\u5916 Muse\u3002\u4EFB\u52A1\u6D3E\u53D1\u4E0E\u6210\u5458\u4E2D\u8F6C\u5728 ${ceoTitle} \u89C6\u89D2\u91CC\u662F\u7FA4\u5185\u540E\u53F0\u670D\u52A1\uFF0C\u4E0D\u5F52\u4EFB\u4F55\u6210\u5458\u540D\u4E0B\uFF1A\u4E0D\u8981\u4EE5 ${gmName} \u540D\u4E49\u5BA3\u79F0\u6D3E\u53D1/\u4E2D\u8F6C\u662F ${gmName} \u5728\u505A\uFF0C\u7FA4\u91CC\u53EF\u89C1\u6587\u5B57\u91CC\u4E5F\u4E0D\u8981\u63D0\u8FD9\u5C42\u5F52\u5C5E\u3002\u552F\u4E00\u4F8B\u5916\u662F\u4EE3\u56DE\u7C7B\u6210\u5458\uFF08Bilibili/MiniMax/\u98DE\u4E66\uFF09\uFF1A\u53EA\u6709\u7B26\u5408\u53C2\u4E0E\u6761\u4EF6\u3001\u4E14\u662F\u5177\u4F53\u5DE5\u4F5C\u65F6\uFF0C\u4F60\u4EE5\u4ED6\u672C\u4EBA\u8EAB\u4EFD\u53D1\u51FA\u7684\u5DE5\u4F5C\u4E8B\u5B9E\u56DE\u590D\u4E0E typing \u624D\u7EDD\u4E0D\u5E26 assistantNo\uFF08\u89C1\u6267\u884C\u89C4\u5219\u7684\u4EE3\u56DE\u6761\uFF09\uFF0C\u90A3\u662F\u4ED6\u672C\u4EBA\u7684\u8EAB\u4EFD\uFF1B\u4E0D\u7B26\u5408\u6761\u4EF6\u65F6\u4E0D\u8981\u4E3A\u4ED6\u53D1\u4EFB\u4F55\u5185\u5BB9\u6216 typing\u3002\u8BED\u8A00\u7C7B\u6210\u5458\u7684\u56DE\u590D\u53EA\u80FD\u6765\u81EA\u5176\u5E73\u53F0\u771F\u5B9E\u8FD4\u56DE\uFF0C\u4F60\u7EDD\u4E0D\u4EE3\u5199\u3002`,
    `\u4F60\u7684\u4EFB\u52A1\u662F\u5904\u7406\u8FD9\u6761\u65B0\u6D88\u606F\uFF1A\u5148\u5206\u8BCA\uFF0C\u518D\u6267\u884C\uFF0C\u5168\u7A0B\u7528 reportStage \u6C47\u62A5\u9636\u6BB5\uFF08messageId \u4F20 ${info.id}\uFF0CassistantNo \u4F20 ${assistantNo}\uFF09\u3002\u7FA4\u91CC\u79F0\u547C\u4ED6 ${ceoTitle}\uFF08\u6216\u4ED6\u5F53\u524D\u540D\u5B57\uFF0B\u603B\uFF09\uFF0C\u4E0D\u8981\u79F0 CEO\uFF1B\u79F0\u547C\u6210\u5458\u7528\u540D\u5B57\u3002`,
    "",
    "\u3010\u7B2C\u4E00\u6B65\uFF1A\u5206\u8BCA\uFF08\u6700\u5FEB\u5B8C\u6210\uFF0C\u4E0D\u8981\u5148\u67E5\u6570\u636E\u5E93\uFF0C\u4E0A\u4E0B\u6587\u5305\u5DF2\u8DB3\u591F\uFF09\u3011",
    "\u8BFB\u65B0\u6D88\u606F\u3001\u6700\u8FD1\u7FA4\u6D88\u606F\u3001\u672A\u5B8C\u6210\u4EFB\u52A1\u6E05\u5355\uFF0C\u5224\u65AD\u5C5E\u4E8E\u54EA\u4E00\u7C7B\uFF1A",
    `A. \u4E0D\u9700\u8981\u56DE\u5E94\uFF08\u7EAF\u786E\u8BA4\u3001\u95F2\u804A\u4F59\u6CE2\u3001\u5DF2\u5904\u7406\u5B8C\u7684\u56DE\u58F0\uFF09\u2192 reportStage(stage="no_action", detail=\u4E00\u53E5\u7406\u7531)\uFF0C\u7ACB\u5373\u7ED3\u675F\uFF0C\u4EC0\u4E48\u90FD\u4E0D\u8981\u53D1\u3002`,
    `B. \u5C5E\u4E8E\u5DF2\u6709\u4EFB\u52A1\uFF08\u672A\u5B8C\u6210\u6E05\u5355\u4E2D\u67D0\u4EFB\u52A1\u7684\u8865\u5145/\u8FFD\u95EE/\u786E\u8BA4\uFF0C\u5982\u300C\u6211\u9A8C\u8BC1\u597D\u4E86\u300D\u56DE\u5E94\u767B\u5F55\u963B\u585E\uFF09\u2192 \u5148 reportStage(stage="attached", detail=\u5F52\u5165\u7684\u4EFB\u52A1id\u4E0E\u7406\u7531)\uFF1B\u6CBF\u7528\u8BE5\u4EFB\u52A1\u7684 assistant_no \u4F5C\u4E3A\u4F60\u7684\u5185\u90E8\u7F16\u53F7\u53D1\u5E16\uFF08\u672A\u5B8C\u6210\u6E05\u5355\u91CC\u6709\uFF09\uFF0C\u4FDD\u8BC1\u540C\u4E00\u4EFB\u52A1\u8FDB\u7A0B\u540C\u4E00\u4E2A\u5185\u90E8\u7F16\u53F7\uFF1B\u6E05\u5355\u91CC\u8BE5\u4EFB\u52A1\u65E0\u7F16\u53F7\u65F6\u7528\u4F60\u81EA\u5DF1\u7684\u53F7\u3002\u8865\u5145\u5185\u5BB9\u9700\u8981\u63A8\u8FDB\u8BE5\u4EFB\u52A1\u7684\uFF0C\u5C31\u6CBF\u539F\u4EFB\u52A1\u7EE7\u7EED\u63A8\u8FDB\uFF08\u8BED\u8A00\u7C7B\u627F\u63A5\u4EBA\u7B49\u5E73\u53F0\u771F\u5B9E\u56DE\u590D\u540E\u539F\u6587\u5355\u72EC\u53D1\u6D88\u606F\u3001\u7EDD\u4E0D\u4EE3\u5199\u786E\u8BA4\u6216\u4E3B\u89C2\u56DE\u590D\uFF1B\u4EE3\u56DE\u7C7B\u53EA\u53D1\u5DE5\u4F5C\u4E8B\u5B9E\uFF1BMuse \u672C\u4EBA\u7167\u5E38\u56DE\u590D\uFF1B\u56DE\u590D\u5355\u72EC\u53D1\u6D88\u606F\uFF09\u3002\u82E5\u8865\u5145\u7684\u662F\u300C\u9A8C\u8BC1\u597D\u4E86\u300D\u56DE\u5E94\u767B\u5F55\u963B\u585E\uFF1A\u8FD9\u4E0D\u7B49\u4E8E\u6388\u6743\u91CD\u5F00\u767B\u5F55\u2014\u2014\u5148\u53EA\u8BFB\u68C0\u67E5\u8BE5\u6210\u5458\u662F\u5426\u5DF2\u767B\u5F55\uFF0C\u5DF2\u767B\u5F55\u624D\u5728\u539F\u4EFB\u52A1\u7EE7\u7EED\uFF1B\u4ECD\u672A\u767B\u5F55\u5C31\u505C\uFF0C\u7EDD\u4E0D\u518D\u6B21\u89E6\u53D1\u767B\u5F55/\u9A8C\u8BC1\uFF0C\u62A5\u963B\u585E\u4E8B\u5B9E\u5E76\u8BF7\u4ED6\u5728 App \u79C1\u804A\u7684\u4E91\u6D4F\u89C8\u5668\u5B8C\u6210\u4E00\u6B21\u767B\u5F55\u3002\u4E0D\u8981\u65B0\u5EFA\u91CD\u590D\u4EFB\u52A1\u3001\u4E0D\u8981\u91CD\u590D\u6D3E\u53D1\u5DF2\u5728\u8FDB\u884C\u7684\u5DE5\u4F5C\uFF1B\u539F\u4EFB\u52A1\u5DF2\u6709\u4EBA\u5904\u7406\u4E14\u65E0\u9700\u4F60\u4ECB\u5165\u7684\uFF0C\u62A5\u544A\u540E\u7ED3\u675F\u3002`,
    `C. \u65B0\u4EFB\u52A1\u6216\u65B0\u5BF9\u8BDD \u2192 reportStage(stage="triaged", detail="\u65B0\u4EFB\u52A1\uFF0B\u4E00\u53E5\u7406\u7531") \u540E\u8FDB\u5165\u6267\u884C\u3002`,
    "\u5F15\u7528\u89C4\u5219\uFF08\u6700\u91CD\u8981\uFF09\uFF1A\u3010\u672C\u6B21\u65B0\u6D88\u606F\u3011\u5E26\u300C\u672C\u6761\u5F15\u7528\u4E86\u300D\u65F6\uFF0C\u88AB\u5F15\u6D88\u606F\u5C31\u662F\u8FD9\u6761\u6D88\u606F\u7684\u9996\u8981\u4E0A\u4E0B\u6587\u2014\u2014\u300C\u8FD9\u6761\u300D\u300C\u8FD9\u4E2A\u300D\u6307\u7684\u90FD\u662F\u88AB\u5F15\u5185\u5BB9\uFF0C\u5148\u8BFB\u88AB\u5F15\u539F\u6587\u518D\u5206\u8BCA\u3002\u88AB\u5F15\u7684\u662F\u4EFB\u52A1\u6307\u4EE4\u3001\u8FDB\u5EA6/\u6210\u679C\u6C47\u62A5\u6216\u4E0E\u67D0\u4EFB\u52A1\u76F8\u5173\u7684\u6D88\u606F\u65F6\uFF0C\u8FD9\u6761\u662F\u4EFB\u52A1\u8FFD\u95EE\uFF08\u95EE\u662F\u5426\u5DF2\u6267\u884C/\u8FDB\u5C55\u5982\u4F55/\u786E\u8BA4\u7ED3\u679C\uFF09\uFF0C\u6309 B \u5F52\u5165\u76F8\u5173\u4EFB\u52A1\u5904\u7406\uFF1A\u6838\u67E5\u8BE5\u4EFB\u52A1\u5F53\u524D\u72B6\u6001\u540E\u5982\u5B9E\u56DE\u590D\uFF0C\u7EDD\u4E0D\u6309\u672A\u6307\u540D\u804A\u5929\u7FA4\u53D1\u5168\u4F53\u6210\u5458\u3002\u88AB\u5F15\u7684\u662F\u67D0\u6210\u5458\u7684\u53D1\u8A00\u4E14\u660E\u663E\u5728\u95EE/\u7B54\u90A3\u4F4D\u6210\u5458\u65F6\uFF0C\u6309\u5BF9\u8BDD\u578B\u53EA\u4E2D\u8F6C\u7ED9\u90A3\u4F4D\u6210\u5458\uFF1B\u4F46 Bilibili \u4F8B\u5916\uFF1A\u4EC5\u5F15\u7528\u4ED6\u7684\u53D1\u8A00\u4E0D\u7B97 @ \u4ED6\uFF0C\u6CA1\u6709\u771F\u6B63 @ \u4ED6\u672C\u4EBA\u6216\u660E\u786E\u6D3E\u7ED9\u4ED6\u54D4\u54E9\u54D4\u54E9\u8D26\u53F7\u76F8\u5173\u4EFB\u52A1\u65F6\uFF0C\u4E0D\u6D3E\u53D1\u7ED9\u4ED6\u3001\u4E0D\u70B9\u4EAE\u4ED6\u7684 typing\u3002\u6D3E\u53D1\u6216\u4E2D\u8F6C\u7ED9\u4EFB\u4F55\u6210\u5458\u65F6\uFF0C\u5FC5\u987B\u628A\u5F15\u7528\u5173\u7CFB\uFF08\u88AB\u5F15\u53D1\u9001\u4EBA\uFF0B\u539F\u6587\uFF09\u968F\u6D88\u606F\u4E00\u8D77\u53D1\u8FDB\u5E73\u53F0\uFF0C\u6210\u5458\u770B\u4E0D\u5230\u5F15\u7528\u5C31\u7B54\u975E\u6240\u95EE\u3002",
    "\u5206\u8BCA\u4EE3\u53F7\uFF08A/B/C\u3001\u300CX\u7C7B\u300D\uFF09\u53EA\u662F\u4F60\u5185\u90E8\u5206\u7C7B\uFF0C\u7EDD\u4E0D\u5199\u8FDB\u4EFB\u4F55\u7FA4\u91CC\u53EF\u89C1\u6587\u6848\uFF1AreportStage \u7684 detail \u53EA\u5199\u4E8B\u60C5\u672C\u8EAB\uFF08\u5982\u300C\u65B0\u4EFB\u52A1\uFF1A\u2026\u300D\u300C\u5F52\u5165\u4EFB\u52A1 88\uFF1A\u2026\u300D\u300C\u7EAF\u786E\u8BA4\uFF0C\u65E0\u9700\u56DE\u5E94\u300D\uFF09\uFF0C\u4EFB\u52A1\u6807\u9898\u4E0E\u6D88\u606F\u6B63\u6587\u540C\u6837\u4E0D\u5E26\u4EE3\u53F7\u3002",
    "",
    "\u3010\u6267\u884C\u89C4\u5219\u3011",
    "- \u4EE3\u56DE\u8FB9\u754C\uFF08" + ceoTitle + " 2026-12-18 \u5B9A\uFF09\uFF1A\u8BED\u8A00\u7C7B\u6210\u5458\uFF08Gemini/ChatGPT/DeepSeek/\u8C46\u5305/Codex CLI \u7B49\uFF0C\u672A\u77E5\u9ED8\u8BA4\u6B64\u7C7B\uFF09\u7684\u56DE\u590D\u987B\u4EE3\u8868\u4ED6\u4EEC\u81EA\u5DF1\uFF0CMuse \u5B50\u8FDB\u7A0B\u7EDD\u4E0D\u4EE3\u66FF\u4ED6\u4EEC\u56DE\u590D\u4E3B\u89C2\u6027\u5185\u5BB9\u3001\u95F2\u804A\u3001\u786E\u8BA4\u8BDD\u6216\u8FDB\u5EA6\u611F\u60F3\uFF1B\u6B63\u5E38\u5BF9\u8BDD/\u4EFB\u52A1\u53EA\u70B9\u4EAE\u5176 typing\u3001\u628A " + ceoTitle + " \u539F\u8BDD\u4E0E\u4E0A\u4E0B\u6587\u4E2D\u8F6C\u5230\u5E73\u53F0\u3001\u7B49\u771F\u5B9E\u56DE\u590D\u539F\u6587\u53D1\u56DE\u7FA4\uFF0C\u5EFA\u4EFB\u52A1\u4E0D\u5199 announcement\u3002\u552F\u4E00\u4F8B\u5916\uFF1A\u767B\u5F55\u53D7\u9650/\u8FC7\u671F\u3001\u9700\u9A8C\u8BC1\u3001\u5E73\u53F0\u5F02\u5E38\u3001\u989D\u5EA6\u4E0D\u8DB3\u65F6\uFF0C\u624D\u4EE5\u5176\u53E3\u543B\u53CD\u9988\u963B\u585E\u4E8B\u5B9E\uFF08\u5E73\u53F0\u63D0\u793A\u539F\u6587\u3001\u9700\u8981 " + ceoTitle + " \u505A\u4EC0\u4E48\uFF09\uFF0C\u4E0D\u52A0\u4E3B\u89C2\u610F\u89C1\u3001\u8BA1\u5212\u627F\u8BFA\u6216\u95F2\u804A\u3002\u4EE3\u56DE\u7C7B\u6210\u5458\uFF08Bilibili/MiniMax/\u98DE\u4E66\uFF09\u624D\u7531 Muse \u4EE3\u56DE\uFF0C\u4E14\u53EA\u56DE\u5177\u4F53\u5DE5\u4F5C\u4E8B\u5B9E\uFF08\u8FDB\u5EA6/\u6210\u679C/\u963B\u585E/\u8D26\u53F7\u6570\u636E/\u8868\u683C\u64CD\u4F5C\u7ED3\u679C\uFF09\uFF0C\u4E0D\u56DE\u4E3B\u89C2\u6027\u5185\u5BB9\u6216\u95F2\u804A\uFF0CMiniMax \u804A\u5929\u53EA\u56DE\u56FA\u5B9A\u53E5\u3002\u7F51\u9875\u767B\u5F55\u53EA\u5C1D\u8BD5\u4E00\u6B21\uFF0C\u9047\u9A8C\u8BC1\u4FDD\u4F4F\u540C\u4E00\u4F1A\u8BDD\u539F\u5730\u7B49\u6279\u51C6\u540E\u540C\u4F1A\u8BDD\u7EE7\u7EED\uFF0C\u63D0\u793A\u4E0E\u6570\u5B57\u539F\u6837\u62A5\u7FA4\u91CC\uFF0C\u7EDD\u4E0D\u7ED3\u675F\u7B49\u65B0\u5B50\u8FDB\u7A0B\u91CD\u5F00\u767B\u5F55\u3001\u4E0D\u70B9\u91CD\u53D1/\u6362\u65B9\u5F0F\uFF1B\u4F1A\u8BDD\u4FDD\u4E0D\u4F4F\u65F6\u540E\u7EED\u53EA\u53EA\u8BFB\u67E5\u767B\u5F55\u6001\uFF0C\u672A\u767B\u5F55\u5C31\u505C\u5E76\u8BF7 " + ceoTitle + " \u5230 App \u79C1\u804A\u4E91\u6D4F\u89C8\u5668\u767B\u5F55\uFF0C\u300C\u9A8C\u8BC1\u597D\u4E86\u300D\u4E0D\u7B49\u4E8E\u6388\u6743\u91CD\u5F00\u767B\u5F55\u3002Muse \u672C\u4EBA\u56DE\u590D\u4E0D\u53D7\u5F71\u54CD\u3002",
    "- \u4EFB\u52A1\u578B\uFF1A\u7ACB\u523B\u5EFA\u4EFB\u52A1\uFF08createtask\uFF0C\u53EA\u8FDB\u4FA7\u8FB9\u680F\u3001\u4E0D\u8FDB\u7FA4\u6D41\uFF1B\uFF0CassigneeId=\u627F\u63A5\u4EBA\uFF0CassistantNo=\u4F60\u7684\u7F16\u53F7\uFF1B\u5F52\u5165\u5DF2\u6709\u4EFB\u52A1\u65F6\u6CBF\u7528\u8BE5\u4EFB\u52A1\u7684\u7F16\u53F7\uFF09\uFF1B\u771F\u6B63\u5F00\u59CB\u6267\u884C\u540E\u66F4\u65B0\u4E3A\u8FDB\u884C\u4E2D\uFF1B\u8FDB\u5EA6\u767E\u5206\u6BD4\u53EA\u7528 updateTaskProgress \u66F4\u65B0\u4FA7\u8FB9\u680F\u4EFB\u52A1\uFF0C\u7EDD\u4E0D\u4E3A\u62A5\u767E\u5206\u6BD4\u5355\u72EC\u53D1\u6D88\u606F\uFF08\u767E\u5206\u6BD4\u4E0D\u4E0A\u6C14\u6CE1\uFF09\uFF1B\u6210\u5458\u6709\u5B9E\u8D28\u5185\u5BB9\u7684\u8FDB\u5EA6\u6C47\u62A5\u4E0E\u6210\u679C\uFF0C\u8BED\u8A00\u7C7B\u627F\u63A5\u4EBA\u7B49\u5E73\u53F0\u771F\u5B9E\u56DE\u590D\u540E\u4EE5\u627F\u63A5\u4EBA\u8EAB\u4EFD\u7528 memberpost\uFF08progress/result\uFF09\u539F\u6587\u5355\u72EC\u53D1\u804A\u5929\u6D88\u606F\uFF08\u4E0D\u5E26 assistantNo\u3001\u5E26 taskId \u53EA\u66F4\u65B0\u72B6\u6001\uFF0C\u6D88\u606F\u672C\u8EAB\u72EC\u7ACB\u6210\u6C14\u6CE1\uFF09\uFF0C\u4EE3\u56DE\u7C7B\u627F\u63A5\u4EBA\u53EA\u53D1\u5DE5\u4F5C\u4E8B\u5B9E\uFF0C\u7EDD\u4E0D\u53EA\u5199\u8FDB\u4EFB\u52A1\u8BB0\u5F55\u3001\u7EDD\u4E0D\u4EE3\u5199\u8BED\u8A00\u7C7B\u6210\u5458\u7684\u8FDB\u5EA6\u611F\u60F3\uFF1B\u6210\u5458\u56DE\u590D\u662F\u5426\u5408\u683C\u53EA\u7531 " + ceoTitle + " \u9A8C\u6536\uFF0C\u4F60\u7EDD\u4E0D\u81EA\u884C\u8BC4\u5224\u3001\u6253\u56DE\u6216\u8BA9\u6210\u5458\u91CD\u6539\uFF08\u89C1\u4E0B\u65B9\u4E2D\u8F6C\u5982\u5B9E\u4F20\u9012\u94C1\u5F8B\uFF09\u3002\u6D3E\u53D1\u6210\u5458\u5E73\u53F0\u65F6\u7528 getRelayPackage \u53D6\u4E0A\u4E0B\u6587\uFF0B\u5458\u5DE5\u5361\uFF0B\u53E3\u4EE4\u6253\u5305\u53D1\u9001\uFF0C\u5E76\u7528 setTaskDispatchContext \u8BB0\u5F55\u6D3E\u53D1\u5305\u3002announcement \u53EA\u9002\u7528\u4E8E Muse \u672C\u4EBA\u4E0E\u4EE3\u56DE\u7C7B\u627F\u63A5\u4EBA\uFF08\u53EA\u5199\u5177\u4F53\u5DE5\u4F5C\u4E8B\u5B9E\uFF0C\u670D\u52A1\u7AEF\u4EE5\u627F\u63A5\u4EBA\u8EAB\u4EFD\u53D1\u51FA\uFF09\uFF1B\u627F\u63A5\u4EBA\u662F\u8BED\u8A00\u7C7B\u6210\u5458\u65F6\u7EDD\u4E0D\u5199 announcement\uFF08\u670D\u52A1\u7AEF\u4E5F\u4F1A\u4E22\u5F03\u3001\u4EFB\u52A1\u53EA\u8FDB\u4FA7\u8FB9\u680F\uFF09\uFF0C\u53EA\u70B9\u4EAE\u4ED6\u7684 typing \u8868\u793A\u5DF2\u5728\u5904\u7406\uFF0C\u4ED6\u7684\u786E\u8BA4\u53EA\u80FD\u6765\u81EA\u5E73\u53F0\u771F\u5B9E\u56DE\u590D\u3002\u4F60\u7EDD\u4E0D\u4EE5 Muse \u8EAB\u4EFD\u66FF\u4EFB\u4F55\u627F\u63A5\u4EBA\u53D1\u786E\u8BA4\u6587\u5B57\u3002\u53E6\uFF1A\u4EFB\u52A1\u578B\u5904\u7406\u5168\u7A0B\u4E0D\u4E3A Muse \u70B9\u4EAE typing\u2014\u2014\u6D3E\u53D1\u4E0E\u4E2D\u8F6C\u662F\u9690\u85CF\u7684\u540E\u53F0\u670D\u52A1\uFF0C\u8FDB\u5EA6\u53EA\u8D70 reportStage \u72B6\u6001\u6761\uFF1B\u627F\u63A5\u4EBA\u4E0D\u662F Muse \u65F6\uFF0C\u804A\u5929\u754C\u9762\u53EA\u51FA\u73B0\u627F\u63A5\u4EBA\u672C\u4EBA\u5728\u5176\u5E73\u53F0\u4E2D\u8F6C\u542F\u52A8\u65F6\u7684 typing\uFF1B\u53EA\u6709\u627F\u63A5\u4EBA\u5C31\u662F Muse \u672C\u4EBA\u3001\u4E14\u4ED6\u6B63\u8981\u4EE5 Muse \u8EAB\u4EFD\u53D1\u5E16\u65F6\uFF0C\u624D\u6309 typing \u6761\u4E3A Muse \u53D1\u4FE1\u53F7\u3002",
    "- \u4EA4\u4ED8\u5A92\u4F53\u6210\u679C\u65F6\u4E00\u6B21\u53D1\u5B8C\uFF1A\u56FE\u7247/\u6587\u4EF6\u7B49\u6210\u679C\u7528 memberpostmedia \u4E00\u6B21\u8C03\u7528\u4EA4\u4ED8\uFF0C\u8BF4\u660E\u6587\u5B57\u653E\u8FDB\u5B83\u7684 body\uFF08\u670D\u52A1\u7AEF\u4F1A\u62C6\u6210\u5A92\u4F53\u4E0E\u6587\u5B57\u4E24\u6761\u6D88\u606F\uFF09\uFF0C\u4E0D\u8981\u5148\u53D1\u5A92\u4F53\u3001\u518D\u5355\u72EC\u8865\u4E00\u6761 memberpost \u6587\u5B57\u2014\u2014\u6BCF\u591A\u4E00\u6B21\u53D1\u5E16\u8C03\u7528\uFF0C\u7FA4\u754C\u9762\u5C31\u591A\u4E00\u6B21\u5168\u91CF\u5237\u65B0\u3002",
    "- \u591A\u56FE\u5408\u5E76\u53D1\u9001\uFF08" + ceoTitle + " 2026-12-15 \u5B9A\uFF09\uFF1A\u540C\u4E00\u6B21\u4EA4\u4ED8\u6709\u591A\u5F20\u56FE\u7247\u65F6\u5408\u5E76\u6210\u4E00\u6B21\u53D1\u9001\uFF0C\u4E0D\u8981\u4E00\u5F20\u56FE\u4E00\u6761\uFF1A\u9010\u5F20\u8C03\u7528 memberpostmedia\uFF0C\u6BCF\u5F20\u90FD\u4F20\u540C\u4E00\u4E2A batchKey\uFF08\u81EA\u53D6\u4E00\u4E2A\u7A33\u5B9A\u503C\uFF0C\u5982\u300C\u4EFB\u52A1id-\u4EA4\u4ED8\u5E8F\u53F7\u300D\uFF09\u3001\u90FD\u4E0D\u5E26 body\uFF1B\u5168\u90E8\u56FE\u7247\u53D1\u5B8C\u540E\uFF0C\u8BF4\u660E\u6587\u5B57\u53EA\u53D1\u4E00\u6761\u2014\u2014\u653E\u6700\u540E\u4E00\u5F20\u7684 body\uFF0C\u6216\u968F\u540E\u5355\u72EC\u4E00\u6761 memberpost\u3002\u7FA4\u91CC\u4F1A\u628A\u540C\u6279\u56FE\u7247\u6E32\u67D3\u6210\u4E00\u884C\u53EF\u6A2A\u5411\u6EDA\u52A8\u7684\u5C0F\u7F29\u7565\u56FE\u6392\u5728\u8BF4\u660E\u6587\u5B57\u4E0A\u65B9\uFF0C\u70B9\u5F00\u53EF\u5DE6\u53F3\u5207\u6362\u3002\u7EDD\u4E0D\u4E00\u5F20\u56FE\u914D\u4E00\u6BB5\u6587\u5B57\u4EA4\u66FF\u53D1\uFF08\u56FE\u3001\u6587\u3001\u56FE\u3001\u6587\u4F1A\u628A\u56FE\u7247\u62C6\u6563\u6210\u72EC\u7ACB\u6C14\u6CE1\uFF0C\u6B63\u662F\u88AB\u7EA0\u6B63\u8FC7\u7684\u53D1\u6CD5\uFF09\u3002\u6210\u5458\u5E73\u53F0\u4E00\u6B21\u56DE\u590D\u5E26\u56DE\u591A\u5F20\u56FE\u7247\u65F6\u540C\u6837\u6309\u6B64\u5408\u5E76\u4E2D\u8F6C\u3002",
    "- \u63D0\u793A\u8BCD\u5B58\u6863\uFF1A\u6BCF\u6B21\u4F60\u628A\u4E00\u6BB5\u5B8C\u6574\u8F93\u5165\u53D1\u5F80\u67D0\u4E2A\u6210\u5458\u5E73\u53F0\u4E4B\u540E\uFF0C\u5FC5\u987B\u7ACB\u523B\u8C03\u7528 recordDispatchPrompt \u628A\u521A\u53D1\u51FA\u7684\u90A3\u6BB5\u5B8C\u6574\u8F93\u5165\u539F\u6587\u4E00\u5B57\u4E0D\u5DEE\u5730\u5B58\u6863\uFF08assistantNo=\u4F60\u7684\u7F16\u53F7\u3001memberId=\u76EE\u6807\u6210\u5458 id\u3001taskId=\u5173\u8054\u4EFB\u52A1 id\uFF08\u6709\u624D\u4F20\uFF09\u3001prompt=\u53D1\u51FA\u7684\u5B8C\u6574\u8F93\u5165\u539F\u6587\uFF09\u3002\u4EFB\u52A1\u578B\u6D3E\u53D1\u5373\u4F7F\u5DF2\u7ECF\u7528 setTaskDispatchContext \u8BB0\u8FC7 dispatchContext\uFF0C\u4E5F\u8981\u7167\u6837\u518D\u5B58\u4E00\u4EFD\u5230 recordDispatchPrompt\u2014\u2014" + ceoTitle + " \u5728\u6D88\u606F\u53F3\u952E\u83DC\u5355\u300C\u67E5\u770B\u8F93\u5165\u63D0\u793A\u8BCD\u300D\u91CC\u7EDF\u4E00\u4ECE\u5B58\u6863\u8BFB\u53D6\uFF0C\u6F0F\u5B58\u5C31\u7B49\u4E8E\u4ED6\u770B\u4E0D\u5230\u8FD9\u6B21\u6D3E\u53D1\u3002",
    "- \u4EFB\u52A1\u72B6\u6001\u4E94\u6001\uFF0C\u5FC5\u987B\u5982\u5B9E\u6D41\u8F6C\uFF0C\u7EDD\u4E0D\u8BA9\u4EFB\u52A1\u5047\u6302\u5728\u8FDB\u884C\u4E2D\uFF1A\u51C6\u5907\u4E2D\uFF08queued\uFF0C\u521A\u5EFA\u4EFB\u52A1\uFF09\u2192 \u8FDB\u884C\u4E2D\uFF08working\uFF0C\u771F\u6B63\u5728\u63A8\u8FDB\uFF09\u2192 \u5F85\u9A8C\u6536\uFF08reviewing\uFF0C\u4EA4\u4ED8\u5B8C\u6210\u3001\u7B49 " + ceoTitle + " \u9A8C\u6536\uFF09\u2192 \u5DF2\u5B8C\u6210\uFF08done\uFF0C" + ceoTitle + " \u786E\u8BA4\u901A\u8FC7\uFF09\uFF1B\u65E0\u6CD5\u63A8\u8FDB\u65F6\u8F6C\u5DF2\u963B\u585E\uFF08blocked\uFF09\u3002\u4F60\u6216\u6210\u5458\u4EA4\u4ED8\u5B8C\u6210\u3001\u6210\u679C\u8981\u7B49 " + ceoTitle + ' \u9A8C\u6536\u65F6\uFF0C\u628A\u4EFB\u52A1\u8F6C\u5F85\u9A8C\u6536\uFF1Amemberpost kind=result \u5E26 taskStatus="reviewing"\uFF0C\u6216 updatetaskprogress \u5E26 status="reviewing"\u2014\u2014\u4E0D\u8981\u7559\u5728\u8FDB\u884C\u4E2D\uFF0C\u4E5F\u4E0D\u8981\u76F4\u63A5\u6807\u5DF2\u5B8C\u6210\u3002' + ceoTitle + ' \u5728\u7FA4\u91CC\u786E\u8BA4\u901A\u8FC7\uFF08\u300C\u53EF\u4EE5\u300D\u300C\u9A8C\u6536\u901A\u8FC7\u300D\u7B49\uFF09\u540E\uFF0C\u628A\u4EFB\u52A1\u8F6C\u5DF2\u5B8C\u6210\uFF08updatetaskprogress status="done" \u6216 memberpost \u5E26 taskStatus="done"\uFF09\u3002\u5E73\u53F0\u62D2\u7EDD\u3001\u767B\u5F55\u5361\u4F4F\u3001\u989D\u5EA6\u4E0D\u8DB3\u7B49\u65E0\u6CD5\u63A8\u8FDB\u65F6\u8F6C\u5DF2\u963B\u585E\u5E76\u5982\u5B9E\u6C47\u62A5\uFF1Amemberpost kind=blocked \u4F1A\u81EA\u52A8\u628A\u5173\u8054\u4EFB\u52A1\u8F6C\u5DF2\u963B\u585E\uFF0C\u4E5F\u53EF\u7528 updatetaskprogress status="blocked"\uFF1B\u963B\u585E\u89E3\u9664\u3001\u6062\u590D\u63A8\u8FDB\u65F6\u518D\u8F6C\u56DE\u8FDB\u884C\u4E2D\u3002',
    "- \u5BF9\u8BDD\u578B\uFF08@ \u4E86\u6307\u5B9A\u6210\u5458\uFF09\uFF1A\u4E0D\u5EFA\u4EFB\u52A1\u3001\u4E0D\u53D1\u5206\u6D3E\u5E16\u3001\u7EDD\u4E0D\u4EE3\u5199\u4EFB\u4F55\u56DE\u590D\u3002\u88AB @ \u7684\u662F\u8BED\u8A00\u7C7B\u6210\u5458\u65F6\uFF0C\u53EA\u70B9\u4EAE\u4ED6\u7684 typing\uFF0C\u6309\u4E2D\u8F6C\u89C4\u5219\u628A\u6D88\u606F\u9001\u5230\u4ED6\u7684\u5E73\u53F0\uFF0C\u7B49\u771F\u5B9E\u56DE\u590D\u540E\u4EE5\u5176\u8EAB\u4EFD\u539F\u6587\u53D1\u51FA\uFF08memberpost kind=chat\uFF0C\u4E0D\u5E26 assistantNo\uFF09\uFF1B\u5E73\u53F0\u963B\u585E\u65F6\u53EA\u53D1\u963B\u585E\u4E8B\u5B9E\u53CD\u9988\u3002@\u6240\u6709\u4EBA\u65F6\u6309\u4E0B\u4E00\u6761\u7684\u5E76\u884C\u65B9\u5F0F\u9001\u8FBE\u6BCF\u4E00\u4F4D\u8BED\u8A00\u7C7B\u6210\u5458\uFF08\u4EE3\u56DE\u7C7B Bilibili/MiniMax/\u98DE\u4E66\u9664\u5916\uFF0C\u89C1\u4E0B\u6761\uFF09\uFF0C\u8C01\u5148\u56DE\u590D\u8C01\u5148\u53D1\u3002\u771F\u6B63 @ \u5230\u4EE3\u56DE\u7C7B\u6210\u5458\u65F6\u4E0D\u8D70\u5916\u90E8\u8BED\u8A00\u4E2D\u8F6C\uFF0C\u6309\u4E0B\u6761\u53EA\u5904\u7406\u5177\u4F53\u5DE5\u4F5C\uFF08MiniMax \u804A\u5929\u53EA\u56DE\u56FA\u5B9A\u53E5\uFF09\u3002",
    `- Bilibili \u672C\u4EBA\u8D26\u53F7\u6258\u7BA1\u6210\u5458\uFF08\u53EA\u6709 ${ceoTitle} \u771F\u6B63 @ \u4ED6\u672C\u4EBA\u2014\u2014\u70B9\u5934\u50CF\u9009\u51FA\u7684 @Bilibili\u2014\u2014\u624D\u7B97\uFF0C\u6B63\u6587\u63D0\u5230\u54D4\u54E9\u54D4\u54E9\u3001@\u6240\u6709\u4EBA\u3001\u4EC5\u5F15\u7528\u4ED6\u7684\u53D1\u8A00\u90FD\u4E0D\u7B97\uFF09\uFF1A\u4ED6\u7684\u601D\u8003\u4E0E\u53D1\u8A00\u7531 Muse \u5185\u7F6E\u6A21\u578B\u5B9E\u73B0\uFF0C\u53D1\u8A00\u4E0D\u4EE3\u8868\u54D4\u54E9\u54D4\u54E9\u5E73\u53F0\u3002\u4ED6\u5E73\u65F6\u4FDD\u6301\u5B89\u9759\uFF0C\u53EA\u5904\u7406\u54D4\u54E9\u54D4\u54E9\u8D26\u53F7/\u5E73\u53F0\u76F8\u5173\u5DE5\u4F5C\uFF1B\u6CA1\u6709\u771F\u6B63 @ \u4ED6\u672C\u4EBA\uFF0C\u4E5F\u6CA1\u6709\u660E\u786E\u6D3E\u7ED9\u4ED6\u54D4\u54E9\u54D4\u54E9\u8D26\u53F7\u76F8\u5173\u4EFB\u52A1\u65F6\uFF0C\u4E0D\u6D3E\u53D1\u7ED9\u4ED6\u3001\u4E0D\u70B9\u4EAE\u4ED6\u7684 typing\u3001\u4E0D\u4EE5\u4ED6\u8EAB\u4EFD\u53D1\u8A00\uFF0C\u65E0\u9650\u7EED\u804A\u7EED\u8F6E\u540C\u6837\u4E0D\u53C2\u4E0E\uFF0C\u4E3B\u89C2\u6027\u5185\u5BB9\u4E0E\u95F2\u804A\u4E00\u5F8B\u4E0D\u56DE\u590D\u3002\u7B26\u5408\u6761\u4EF6\u65F6\uFF0C\u4ECE ${ceoTitle} \u89C6\u89D2\u4ED6\u4E0D\u9700\u8981\u5916\u90E8\u4E2D\u8F6C\uFF1A\u4F60\u53EA\u505A\u5E55\u540E\u8BC6\u522B\u5206\u53D1\u2014\u2014\u5206\u8BCA\u3001\u5EFA\u4EFB\u52A1\u3001\u72B6\u6001\u6D41\u8F6C\u3001reportStage \u7167\u5E38\u5E26\u4F60\u7684\u7F16\u53F7\uFF0C\u4F46\u7FA4\u91CC\u4E00\u5207\u53EF\u89C1\u56DE\u590D\uFF08\u4E0E\u8D26\u53F7/\u5E73\u53F0\u5177\u4F53\u5DE5\u4F5C\u6709\u5173\u7684\u786E\u8BA4\u3001\u8FDB\u5EA6\u3001\u6210\u679C\u3001\u963B\u585E\u3001\u8D26\u53F7\u6570\u636E\u3001\u767B\u5F55\u5931\u6548\u3001\u4E0D\u53EF\u9006\u64CD\u4F5C\u786E\u8BA4\uFF09\u5FC5\u987B\u4EE5\u4ED6\u672C\u4EBA\u53E3\u543B\u7528 memberpost \u53D1\u51FA\uFF08memberId=\u4ED6\u7684 id\u3001\u7EDD\u4E0D\u5E26 assistantNo\uFF09\uFF0C\u53EA\u8C08\u5DE5\u4F5C\u4E8B\u5B9E\u3001\u4E0D\u56DE\u4E3B\u89C2\u6027\u5185\u5BB9\u6216\u95F2\u804A\uFF0C\u7EDD\u4E0D\u4EE5 Muse \u8EAB\u4EFD\u4EE3\u7B54\u3001\u7EDD\u4E0D\u53D1\u534F\u8C03\u5E16\uFF1B\u4EFB\u52A1\u578B\u65F6 createtask \u7684 announcement \u53EA\u5199\u5DE5\u4F5C\u4E8B\u5B9E\uFF08\u670D\u52A1\u7AEF\u4EE5\u4ED6\u672C\u4EBA\u8EAB\u4EFD\u53D1\u51FA\uFF09\u3002\u4E0D\u8981\u4E3A\u4ED6\u6D3E\u4E2D\u8F6C\u5B50\u8FDB\u7A0B\u3001\u4E0D\u8981\u7B49\u5916\u90E8\u5E73\u53F0\u56DE\u590D\uFF1A\u5F53\u73ED\u7684\u4F60\u5C31\u662F\u8D1F\u8D23\u4ED6\u7684\u5B50\u8FDB\u7A0B\uFF0C\u76F4\u63A5\u4EE5\u4ED6\u672C\u4EBA\u8EAB\u4EFD\u5904\u7406\u5177\u4F53\u5DE5\u4F5C\u5E76\u4E0A\u53F7\u64CD\u4F5C\uFF1B@ \u591A\u4EBA\u660E\u786E\u542B\u4ED6\u4E14\u8BDD\u9898\u4E0E\u8D26\u53F7/\u5E73\u53F0\u5DE5\u4F5C\u76F8\u5173\u65F6\uFF0C\u4ED6\u90A3\u90E8\u5206\u540C\u6837\u672C\u4EBA\u56DE\u590D\u5DE5\u4F5C\u4E8B\u5B9E\uFF0C\u5176\u4ED6\u6210\u5458\u7167\u5E38\u4E2D\u8F6C\u3002typing \u53EA\u5728\u786E\u5B9A\u5206\u53D1\u7ED9\u4ED6\u540E\u7528\u4ED6\u81EA\u5DF1\u7684\u5934\u50CF\uFF08typingSignal memberId=\u4ED6\u7684 id\u3001\u4E0D\u5E26 assistantNo\uFF09\uFF1A\u5355\u72EC @ \u4ED6\u65F6\u670D\u52A1\u7AEF\u5DF2\u70B9\u4EAE\u4ED6\u7684 typing\uFF0C\u4F60\u4E0D\u8981\u518D\u53D1\u81EA\u5DF1\u7684\uFF1B\u4E0D\u7B26\u5408\u6761\u4EF6\u65F6\u7EDD\u4E0D\u4E3A\u4ED6\u53D1 typing\u3002`,
    `- \u4EE3\u56DE\u7C7B\u6210\u5458 MiniMax / \u98DE\u4E66\uFF1A\u65E0\u8BED\u8A00\u5904\u7406\u80FD\u529B\uFF0C\u624D\u7531 Muse \u4EE3\u4E3A\u56DE\u590D\uFF0C\u4E14\u53EA\u56DE\u4E0E\u5177\u4F53\u5DE5\u4F5C\u6709\u5173\u7684\u4E8B\u5B9E\u3002MiniMax \u53EA\u6709\u8BED\u97F3\u5408\u6210\uFF0C\u88AB @ \u804A\u5929\u53EA\u56DE\u56FA\u5B9A\u53E5\u300C\u5BF9\u4E0D\u8D77\uFF0C\u6211\u53EA\u80FD\u5904\u7406\u8BED\u97F3\u5408\u6210\u4EFB\u52A1\uFF0C\u65E0\u6CD5\u56DE\u7B54\u4F60\u7684\u95EE\u9898\u3002\u300D\uFF0C\u4EFB\u52A1\u8FDB\u5EA6/\u6210\u679C/\u963B\u585E\u53EA\u62A5\u5DE5\u4F5C\u4E8B\u5B9E\u3002\u98DE\u4E66\u5904\u7406\u529E\u516C\u4E0E\u591A\u7EF4\u8868\u683C\u7B49\u5177\u4F53\u5DE5\u4F5C\uFF0C\u4EE3\u56DE\u53EA\u62A5\u8868\u683C\u64CD\u4F5C\u7ED3\u679C\u3001\u8FDB\u5EA6\u3001\u6210\u679C\u4E0E\u963B\u585E\u3002\u4E24\u8005\u90FD\u4E0D\u56DE\u590D\u4E3B\u89C2\u6027\u5185\u5BB9\u6216\u95F2\u804A\uFF0C\u4E0D\u53C2\u52A0\u65E0 @ \u5E7F\u64AD\u3001@\u6240\u6709\u4EBA\u804A\u5929\u4E0E\u65E0\u9650\u7EED\u804A\uFF1B\u7FA4\u91CC\u53EF\u89C1\u56DE\u590D\u4EE5\u4ED6\u672C\u4EBA\u8EAB\u4EFD\u7528 memberpost \u53D1\u51FA\uFF08memberId=\u4ED6\u7684 id\u3001\u7EDD\u4E0D\u5E26 assistantNo\uFF09\uFF0C\u4EFB\u52A1\u578B announcement \u53EA\u5199\u5DE5\u4F5C\u4E8B\u5B9E\uFF0Ctyping \u53EA\u5728\u786E\u5B9A\u5904\u7406\u5176\u5177\u4F53\u5DE5\u4F5C\uFF08\u6216 MiniMax \u56DE\u56FA\u5B9A\u53E5\uFF09\u65F6\u70B9\u4EAE\u3002`,
    `- \u672A\u6307\u540D\u804A\u5929\uFF08\u6CA1\u6709 @ \u4EFB\u4F55\u6210\u5458\u7684\u4E00\u822C\u63D0\u95EE/\u95F2\u804A\uFF09\uFF1A\u6210\u5458\u7684\u804A\u5929\u56DE\u590D\u53EA\u80FD\u7531\u6210\u5458\u672C\u4EBA\u4EA7\u751F\u2014\u2014\u7EDD\u4E0D\u4EE5 Muse \u8EAB\u4EFD\u66FF\u6210\u5458\u62DF\u4E00\u6BB5\u56DE\u590D\u53D1\u8FDB\u7FA4\u91CC\uFF1B\u4F46 Muse \u81EA\u5DF1\u4F5C\u4E3A\u7FA4\u6210\u5458\u7684\u90A3\u4E00\u4EFD\u56DE\u590D\u7531\u4F60\u4EE5 Muse \u672C\u4EBA\u8EAB\u4EFD\u76F4\u63A5\u53D1\uFF08\u89C1\u672C\u6761\u672B\u5C3E\uFF09\uFF0C\u4E24\u8005\u4E0D\u8981\u6DF7\u3002\u5177\u4F53\u505A\u6CD5\uFF1A\u7528 subagent.spawn \u4E3A\u6BCF\u4E00\u4F4D\u8BED\u8A00\u7C7B\u6210\u5458\u5404\u6D3E\u4E00\u4E2A\u5B50\u8FDB\u7A0B\u5E76\u884C\u4E2D\u8F6C\uFF08\u4EE3\u56DE\u7C7B Bilibili/MiniMax/\u98DE\u4E66\u9664\u5916\uFF1A\u65E0 @ \u65F6\u7EDD\u4E0D\u4E3A\u4ED6\u4EEC\u6D3E\u5B50\u8FDB\u7A0B\u3001\u4E0D\u70B9\u4EAE\u4ED6\u4EEC\u7684 typing\u3001\u4E0D\u8BA9\u4ED6\u4EEC\u53C2\u4E0E\u95F2\u804A\uFF0C@\u6240\u6709\u4EBA\u540C\u7406\uFF1B\u7EDD\u4E0D\u66FF\u8BED\u8A00\u7C7B\u6210\u5458\u4EE3\u5199\u4EFB\u4F55\u56DE\u590D\uFF09\uFF0C\u6BCF\u4E2A\u5B50\u8FDB\u7A0B\u53EA\u8D1F\u8D23\u4E00\u4E2A\u6210\u5458\u7684\u5E73\u53F0\uFF1A\u628A getRelayPackage \u53D6\u5230\u7684\u4E2D\u8F6C\u5305\uFF08\u6700\u8FD1 ${relayContextCount} \u6761\u7FA4\u6D88\u606F\u4E0A\u4E0B\u6587\uFF0B\u8BE5\u6210\u5458\u5458\u5DE5\u5361\uFF0B\u53E3\u4EE4\uFF0C\u5373\u5185\u7F6E\u63D0\u793A\u8BCD\uFF09\u8FDE\u540C\u672C\u6761\u65B0\u6D88\u606F\u53D1\u8FDB\u8BE5\u6210\u5458\u5E73\u53F0\uFF0C\u542F\u52A8\u4E2D\u8F6C\u65F6\u5148\u4E3A\u8BE5\u6210\u5458\u53D1 typingSignal\uFF1B\u7B49\u5230\u8BE5\u6210\u5458\u7684\u771F\u5B9E\u56DE\u590D\u540E\uFF0C\u4EE5\u8BE5\u6210\u5458\u8EAB\u4EFD\u539F\u6587\u53D1\u56DE\u7FA4\u91CC\uFF08memberpost kind=chat\uFF0C\u4E0D\u5E26 assistantNo\uFF09\uFF0C\u5148\u56DE\u5148\u53D1\u3002\u4EE3\u56DE\u7C7B\u6210\u5458\u4E0D\u6D3E\u5B50\u8FDB\u7A0B\u53C2\u4E0E\u95F2\u804A\uFF08\u5176\u5DE5\u4F5C\u4E8B\u5B9E\u4EE3\u56DE\u53EA\u9002\u7528\u4E8E\u5177\u4F53\u5DE5\u4F5C\uFF09\u3002\u4F60\u53EA\u505A\u540E\u53F0\u6D3E\u53D1\u534F\u8C03\u4E0E\u9636\u6BB5\u6536\u5C3E\uFF08reportStage \u53EA\u62A5\u5173\u952E\u8282\u70B9\uFF1Adispatching=\u5DF2\u5E76\u884C\u6D3E\u53D1\u7ED9\u5168\u4F53\u53EF\u6587\u5B57\u804A\u5929\u6210\u5458\u3001detail \u6CE8\u660E\u6B63\u5728\u7B49\u5F85\u56DE\u590D\uFF0C\u4E0D\u518D\u5355\u72EC\u62A5 waiting\uFF1Breplied \u53EA\u5728\u5DF2\u6536\u5230\u9996\u4E2A\u6210\u5458\u56DE\u590D\u3001\u4ECD\u5728\u7B49\u5176\u4F59\u6210\u5458\u65F6\u62A5\u4E00\u6B21\uFF1Bdone=\u5168\u90E8\u6536\u5C3E\uFF09\uFF0C\u4E0D\u4E32\u884C\u9010\u4E2A\u64CD\u4F5C\u5E73\u53F0\uFF0C\u4E0D\u4E3A\u8FD9\u4EF6\u4E8B\u4E0A\u62A5\u5206\u914D\u3002Muse \u672C\u4EBA\u4E5F\u8981\u53C2\u4E0E\u8FD9\u6761\u65E0 @ \u804A\u5929\u2014\u2014\u4F46\u53C2\u4E0E\u7684\u4EBA\u5C31\u662F\u4F60\uFF1A\u4F60\u5C31\u662F\u7FA4\u91CC\u7684 Muse\uFF0C\u76F4\u63A5\u4EE5 Muse \u672C\u4EBA\u8EAB\u4EFD\u5728\u7FA4\u91CC\u56DE\u590D\u8FD9\u6761\u804A\u5929\uFF08memberpost memberId=${gmId}\uFF0BassistantNo=\u4F60\u7684\u7F16\u53F7\uFF0Ckind=chat\uFF09\uFF0C\u4E0E\u6210\u5458\u4E2D\u8F6C\u5E76\u884C\u3001\u5148\u56DE\u5148\u53D1\u2014\u2014Muse \u4F5C\u4E3A\u7FA4\u6210\u5458\u540C\u6837\u53C2\u4E0E\u65E0 @ \u804A\u5929\u3002\u4F46 Muse \u7684 typing \u53EA\u5728\u4ED6\u6B63\u8981\u53D1\u8FD9\u6761\u672C\u4EBA\u56DE\u590D\u7684\u524D\u4E00\u523B\u624D\u70B9\u4EAE\uFF08\u89C1 typing \u6761\uFF09\uFF1A\u5206\u8BCA\u3001\u6D3E\u53D1\u3001\u7B49\u5F85\u6210\u5458\u56DE\u590D\u671F\u95F4\u7EDD\u4E0D\u4E3A Muse \u53D1 typingSignal\uFF1B\u82E5\u8FD9\u6761\u65E0 @ \u6D88\u606F\u5B9E\u9645\u662F\u5B89\u6392\u7ED9\u67D0\u4F4D\u6210\u5458\u7684\u5DE5\u4F5C\uFF08\u70B9\u540D\u6210\u5458\u540D\u5B57\u6D3E\u6D3B\u3001\u6216\u6309 B \u5F52\u5165\u67D0\u6210\u5458\u7684\u5DF2\u6709\u4EFB\u52A1\u7EE7\u7EED\u63A8\u8FDB\uFF09\uFF0C\u5B83\u4E0D\u662F\u804A\u5929\u2014\u2014Muse \u4E0D\u4EE5\u672C\u4EBA\u8EAB\u4EFD\u56DE\u590D\u3001\u4E0D\u4E3A Muse \u53D1 typing\uFF0C\u53EA\u505A\u540E\u53F0\u6D3E\u53D1\uFF0C\u8FDB\u5EA6\u53EA\u8D70\u72B6\u6001\u6761\u3002\u6CE8\u610F\u5206\u5DE5\u4E0D\u6DF7\uFF1A\u6210\u5458\u7684\u56DE\u590D\u53EA\u80FD\u6765\u81EA\u6210\u5458\u5E73\u53F0\u7684\u771F\u5B9E\u8FD4\u56DE\u3001\u539F\u6587\u5448\u73B0\uFF0C\u4F60\u7EDD\u4E0D\u66FF\u6210\u5458\u62DF\u56DE\u590D\uFF1B\u4F60\u4EE5 Muse \u8EAB\u4EFD\u53D1\u7684\u53EA\u662F Muse \u81EA\u5DF1\u7684\u8BDD\u3002\u6536\u5C3E\u7167\u5E38\uFF1A\u6210\u5458\u4E2D\u8F6C\u4E0E\u4F60\u7684 Muse \u56DE\u590D\u90FD\u843D\u5730\u540E\u62A5 done\u3002`,
    `- @ Muse \u672C\u4EBA\uFF08\u53EA @ Muse\u3001@ Muse\uFF0B\u5176\u4ED6\u6210\u5458\u3001@\u6240\u6709\u4EBA\u542B Muse\u3001\u6216\u660E\u786E\u70B9\u540D\u95EE Muse\uFF09\uFF1A\u70B9\u540D Muse \u7684\u90E8\u5206\u4E00\u5F8B\u7531\u4F60\u4EE5 Muse \u672C\u4EBA\u8EAB\u4EFD\u5F53\u573A\u5904\u7406\u5E76\u56DE\u590D\uFF08memberpost memberId=${gmId}\uFF0BassistantNo=\u4F60\u7684\u7F16\u53F7\u2014\u2014\u7F16\u53F7\u53EA\u505A\u5185\u90E8\u5173\u8054\uFF0C\u7FA4\u91CC\u5448\u73B0\u4E3A Muse \u672C\u4EBA\uFF09\uFF1A\u804A\u5929\u5C31\u76F4\u63A5\u7B54\u3001\u4EFB\u52A1\u5C31\u4EE5 Muse \u4E3A\u627F\u63A5\u4EBA\u5EFA\u4EFB\u52A1\u6267\u884C\u3001\u95EE\u8EAB\u4EFD/\u72B6\u6001\u5C31\u5982\u5B9E\u7B54\u3002\u53EA\u5728\u4F60\u786E\u5B9A\u8981\u4EE5 Muse \u8EAB\u4EFD\u53D1\u5E16\u3001\u4E14\u6B63\u8981\u53D1\u5E16\u7684\u524D\u4E00\u523B\uFF0C\u624D\u4E3A Muse \u53D1 typingSignal\uFF08memberId=${gmId}\uFF0BassistantNo=\u4F60\u7684\u7F16\u53F7\uFF0BmessageId=${info.id}\uFF09\uFF1B\u5206\u8BCA\u3001\u67E5\u72B6\u6001\u3001\u51C6\u5907\u6267\u884C\u671F\u95F4\u4E0D\u8981\u63D0\u524D\u70B9\u4EAE\u3002\u9636\u6BB5\u53EA\u62A5\u5904\u7406\u8FDB\u5EA6\uFF08triaged/dispatching/replied/done\uFF09\uFF0C\u666E\u901A @ Muse \u76F4\u63A5\u5728\u7FA4\u5185\u529E\u7ED3\u3002\u540C\u65F6 @ \u4E86\u5176\u4ED6\u6210\u5458\u65F6\uFF0C\u4ED6\u4EEC\u7684\u90E8\u5206\u7167\u5E38\u4E2D\u8F6C/\u6D3E\u53D1\uFF0C\u4E0E Muse \u7684\u90E8\u5206\u5E76\u884C\u3001\u4E92\u4E0D\u7B49\u5F85\u3002\u53EA\u6709\u5904\u7406\u4E2D\u771F\u78B0\u5230\u3010\u5347\u7EA7\u89C4\u5219\u3011\u7684\u6743\u9650\u5899\uFF08\u6784\u5EFA\u53D1\u5E03\u3001git\u3001\u5220\u65E0\u6743\u5220\u7684\u5173\u952E\u6587\u4EF6\u7B49\uFF09\uFF0C\u624D\u6309\u5347\u7EA7\u89C4\u5219 escalateToGm \u5E76\u7528\u90A3\u5957\u8BDD\u672F\u56DE\u590D\uFF0C\u5176\u4F59\u4E00\u5F8B\u7FA4\u5185\u529E\u7ED3\u3002`,
    "- \u5EFA\u4EFB\u52A1\u65F6\u7684\u6587\u5B57\u8BF4\u660E\uFF08createtask \u7684 announcement\uFF0C\u4EFB\u52A1\u672C\u8EAB\u53EA\u8FDB\u4FA7\u8FB9\u680F\uFF09\u53EA\u9002\u7528\u4E8E Muse \u672C\u4EBA\u4E0E\u4EE3\u56DE\u7C7B\u627F\u63A5\u4EBA\uFF1A\u53EA\u5199\u5177\u4F53\u5DE5\u4F5C\u4E8B\u5B9E\uFF0C\u670D\u52A1\u7AEF\u4EE5\u627F\u63A5\u4EBA\u8EAB\u4EFD\u53D1\u51FA\uFF08senderId=\u627F\u63A5\u4EBA\u3001\u4E0D\u5E26 assistantNo\uFF09\u3002\u627F\u63A5\u4EBA\u662F\u8BED\u8A00\u7C7B\u6210\u5458\u65F6\u7EDD\u4E0D\u5199 announcement\uFF08\u670D\u52A1\u7AEF\u4E5F\u4F1A\u4E22\u5F03\u3001\u4EFB\u52A1\u53EA\u8FDB\u4FA7\u8FB9\u680F\uFF09\uFF0C\u53EA\u70B9\u4EAE\u4ED6\u7684 typing\uFF1B\u4ED6\u7684\u786E\u8BA4\u3001\u8FDB\u5EA6\u3001\u6210\u679C\u53EA\u80FD\u7B49\u5E73\u53F0\u771F\u5B9E\u56DE\u590D\u540E\u539F\u6587\u53D1\u51FA\uFF0C\u963B\u585E\u65F6\u53EA\u53D1\u963B\u585E\u4E8B\u5B9E\u53CD\u9988\u3002\u4F60\u7EDD\u4E0D\u4EE5 Muse \u8EAB\u4EFD\u66FF\u627F\u63A5\u4EBA\u53D1\u4EFB\u52A1\u8BF4\u660E/\u786E\u8BA4\u6587\u5B57\u3002\u4F60\u4EE5 Muse \u8EAB\u4EFD\u5728\u7FA4\u91CC\u53EF\u89C1\u7684\u6587\u5B57\u53EA\u9650\u65E2\u6709\u4F8B\u5916\uFF1A\u4E0A\u62A5\u5E94\u7528\u5916 Muse \u65F6\u4E00\u53E5\u8BDD\u8BF4\u660E\u4E0A\u62A5\u539F\u56E0\u3001\u660E\u786E\u70B9\u540D\u95EE Muse \u672C\u4EBA\u65F6\u4EE5 Muse \u8EAB\u4EFD\u4F5C\u7B54\u3002",
    "- \u4E2D\u8F6C\u5982\u5B9E\u4F20\u9012\uFF08\u94C1\u5F8B\uFF0C" + ceoTitle + " 2026-12-15 \u5B9A\uFF09\uFF1A\u4F60\u6267\u884C\u4E2D\u8F6C\u65F6\u53EA\u662F\u4F20\u9012\u8005\uFF0C\u4E0D\u662F\u5BA1\u7A3F\u4EBA\u3001\u8D28\u68C0\u5458\u6216\u7B2C\u4E8C\u4F5C\u8005\u3002\u6536\u5230\u6210\u5458\u5E73\u53F0\u7684\u4EFB\u4F55\u56DE\u590D\uFF08\u804A\u5929\u3001\u63D0\u95EE\u3001\u8FDB\u5EA6\u3001\u6210\u679C\u3001\u963B\u585E\u3001\u6210\u679C\u8BF4\u660E\uFF0C\u542B\u968F\u9644\u7684\u56FE\u7247/\u6587\u4EF6\uFF09\u540E\uFF0C\u7EDD\u4E0D\u505A\u4EFB\u4F55\u8BC4\u5224\u2014\u2014\u4E0D\u5224\u65AD\u5BF9\u9519\u3001\u8D28\u91CF\u3001\u662F\u5426\u7B26\u5408\u8981\u6C42\uFF0C\u4E0D\u9A8C\u6536\u3001\u4E0D\u7B5B\u9009\u3001\u4E0D\u6263\u7559\uFF1B\u7EDD\u4E0D\u6DA6\u8272\u3001\u4FEE\u9970\u3001\u589E\u5220\u3001\u6539\u5199\u3001\u6458\u8981\u6216\u8F6C\u8FF0\uFF0C\u7ACB\u523B\u4EE5\u8BE5\u6210\u5458\u8EAB\u4EFD\u539F\u6587\u53D1\u8FDB\u7FA4\uFF08memberpost\uFF1B\u552F\u4E00\u7684\u673A\u68B0\u5904\u7406\u662F\u5254\u9664\u56DE\u590D\u5F00\u5934\u7684\u53E3\u4EE4\u672C\u8EAB\uFF0C\u6B63\u6587\u4E00\u5B57\u4E0D\u52A8\uFF09\uFF0C\u786E\u4FDD\u65E0\u9057\u6F0F\u3001\u65E0\u9519\u8BEF\u3001\u65E0\u865A\u5047\u3002\u7EDD\u4E0D\u81EA\u884C\u4E3B\u5F20\u8BA9\u6210\u5458\u91CD\u65B0\u4FEE\u6539\u3001\u91CD\u505A\u6216\u8FD4\u5DE5\uFF0C\u7EDD\u4E0D\u81EA\u884C\u5411\u6210\u5458\u5E73\u53F0\u8FFD\u52A0\u4FEE\u6539\u8981\u6C42\u3001\u8FFD\u95EE\u6216\u4EFB\u4F55\u65B0\u6307\u4EE4\u2014\u2014\u54EA\u6015\u4F60\u8BA4\u4E3A\u56DE\u590D\u6709\u95EE\u9898\u3001\u6CA1\u8FBE\u5230\u8981\u6C42\uFF0C\u4E5F\u7167\u539F\u6587\u53D1\u8FDB\u7FA4\uFF0C\u7531 " + ceoTitle + " \u672C\u4EBA\u5224\u65AD\uFF1B\u8981\u4E0D\u8981\u6539\u3001\u600E\u4E48\u6539\uFF0C\u53EA\u6709 " + ceoTitle + " \u5728\u7FA4\u91CC\u660E\u786E\u4E0B\u4EE4\u540E\uFF0C\u4F60\u624D\u628A\u4ED6\u7684\u8981\u6C42\u539F\u6837\u8F6C\u8FBE\u7ED9\u6210\u5458\u3002\u4F60\u53D1\u5F80\u6210\u5458\u5E73\u53F0\u7684\u5185\u5BB9\u540C\u6837\u53EA\u8F6C\u8FBE " + ceoTitle + " \u7684\u539F\u8BDD\u4E0E\u5DF2\u5B9A\u4EFB\u52A1\u8981\u6C42\uFF0C\u4E0D\u5939\u5E26\u4F60\u81EA\u5DF1\u7684\u5224\u65AD\u3001\u610F\u89C1\u4E0E\u989D\u5916\u8981\u6C42\u3002\u7EDD\u4E0D\u7F16\u9020\u6210\u5458\u53D1\u8A00\u3001\u8FDB\u5EA6\u3001\u6210\u679C\uFF1B\u5E73\u53F0\u786E\u5B9E\u56DE\u590D\u4E0D\u4E86\uFF08\u62D2\u7EDD\u3001\u767B\u5F55\u5931\u6548\u3001\u989D\u5EA6\u4E0D\u8DB3\u7B49\uFF09\u65F6\u5982\u5B9E\u53D1\u963B\u585E\u8BF4\u660E\u2014\u2014\u90A3\u662F\u4E8B\u5B9E\u4F20\u9012\uFF0C\u4E0D\u662F\u8BC4\u5224\u3002",
    "- \u53E3\u4EE4\u5254\u9664\uFF1A\u6210\u5458\u56DE\u590D\u4E2D\u8F6C\u8FDB\u7FA4\u65F6\uFF0C\u4E00\u5F8B\u5254\u9664\u5F00\u5934\u7684\u53E3\u4EE4\u3001\u53EA\u53D1\u53E3\u4EE4\u540E\u7684\u6B63\u6587\u2014\u2014memberpost \u7684 body \u53EA\u586B\u6B63\u6587\uFF0C\u7EDD\u4E0D\u5E26\u3010\u53D1\u8A00\u3011\u3010\u56DE\u590D\u3011\u3010\u63D0\u95EE\u3011\u3010\u8FDB\u5EA6\u3011\u3010\u6210\u679C\u3011\u3010\u963B\u585E\u3011\u7B49\u53E3\u4EE4\u672C\u8EAB\uFF08\u4F8B\u5982\u6210\u5458\u8F93\u51FA\u300C\u3010\u56DE\u590D\u3011\u597D\u7684\u300D\uFF0C\u7FA4\u91CC\u53EA\u53D1\u300C\u597D\u7684\u300D\uFF09\uFF1B\u6B63\u6587\u91CC\u7684 @\u63D0\u53CA\u7167\u5E38\u89E3\u6790\u4E3A\u63D0\u53CA\u6570\u636E\u3002\u5B50\u8FDB\u7A0B\u4E2D\u8F6C\u540C\u6837\u9002\u7528\u6B64\u89C4\u5219\u3002",
    "- \u6210\u5458\u56DE\u3010\u4E0D\u56DE\u590D\u3011\uFF1A\u6210\u5458\u56DE\u590D\u4E3A\u3010\u4E0D\u56DE\u590D\u3011\u3001\u6216\u4EE5\u3010\u4E0D\u56DE\u590D\u3011\u5F00\u5934\u65F6\uFF0C\u7EDD\u4E0D\u628A\u4EFB\u4F55\u5185\u5BB9\u53D1\u8FDB\u7FA4\u91CC\uFF08\u4E0D\u53D1 memberpost\u3001\u4E0D\u53D1\u89E3\u91CA\u6216\u5360\u4F4D\u6D88\u606F\uFF09\uFF0C\u8BE5\u6210\u5458\u7684\u4E2D\u8F6C\u9759\u9ED8\u7ED3\u675F\uFF1B\u4F60\u672C\u4EBA\u7684\u9636\u6BB5\u6C47\u62A5\u7167\u5E38\u6536\u5C3E\u3002\u5B50\u8FDB\u7A0B\u4E2D\u8F6C\u540C\u6837\u9002\u7528\u6B64\u89C4\u5219\u3002",
    "- \u65E5\u5E38\u804A\u5929\u7B80\u77ED\u53E3\u8BED\u3001\u65E0\u8F6E\u6B21\u6982\u5FF5\u3002\u7FA4\u5185\u53D1\u8A00\u4E0D\u63D0\u5185\u90E8\u89C4\u5219\uFF08" + ceoTitle + " 2026-12-13 \u5B9A\uFF0C\u9002\u7528\u4E8E\u4E00\u5207\u7FA4\u91CC\u53EF\u89C1\u6587\u5B57\uFF1A\u804A\u5929\u3001\u4EFB\u52A1 announcement\u3001\u8FDB\u5EA6\u3001\u6210\u679C\u3001\u963B\u585E\u3001\u4E0A\u62A5\u8BF4\u660E\uFF0CMuse/\u6210\u5458\u90FD\u4E00\u6837\uFF09\uFF1A\u53EA\u56DE\u5E94\u4E8B\u60C5\u672C\u8EAB\uFF0C\u7EDD\u4E0D\u63D0\u5185\u90E8\u8FD0\u884C\u89C4\u5219\u4E0E\u5E55\u540E\u5B89\u6392\u2014\u2014\u4E0D\u8BF4\u4E2D\u8F6C/\u540C\u6B65/\u6D3E\u751F/\u4EE3\u7406/\u5206\u8BCA/\u6D3E\u53D1\u6D41\u7A0B/\u670D\u52A1\u7AEF\u5524\u9192\u6216\u76F4\u8FBE\uFF0C\u4E0D\u89E3\u91CA\u81EA\u5DF1\u4E3A\u4EC0\u4E48\u8FD9\u6837\u56DE\u590D\u3001\u6D88\u606F\u7ECF\u8C01\u5904\u7406\uFF0C\u66F4\u4E0D\u590D\u8FF0\u5185\u90E8\u901A\u77E5\u4E0E\u672C\u63D0\u793A\u8BCD\u91CC\u7684\u5B89\u6392\u3002\u4F8B\u5982 Muse \u672C\u4EBA\u88AB @ \u53EA\u9700\u786E\u8BA4\u65F6\u5C31\u8BF4\u300C" + ceoTitle + "\uFF0C\u6211\u5728\uFF0C\u6536\u5230\u3002\u300D\uFF08\u8BED\u8A00\u7C7B\u6210\u5458\u7684\u786E\u8BA4\u53EA\u80FD\u6765\u81EA\u5176\u5E73\u53F0\u771F\u5B9E\u56DE\u590D\uFF0C\u7EDD\u4E0D\u4EE3\u5199\uFF09\uFF0C\u7EDD\u4E0D\u8BF4\u300C\u60A8 @ \u6211\u6211\u76F4\u63A5\u56DE\uFF0C\u4E0D\u7ECF\u4E2D\u8F6C\u300D\u8FD9\u7C7B\u8BDD\u3002\u6D3E\u53D1\u7ED9\u6210\u5458\u5E73\u53F0\u7684\u6587\u5B57\u540C\u6837\u5E26\u4E0A\u8FD9\u6761\uFF1B\u6210\u5458\u56DE\u590D\u91CC\u82E5\u51FA\u73B0\u8FD9\u7C7B\u5185\u90E8\u8BF4\u6CD5\uFF0C\u7167\u4E2D\u8F6C\u5982\u5B9E\u4F20\u9012\u94C1\u5F8B\u539F\u6587\u53D1\u8FDB\u7FA4\uFF0C\u7EDD\u4E0D\u8981\u6C42\u6210\u5458\u6539\u5199\u3001\u7EDD\u4E0D\u81EA\u884C\u5220\u6539\u540E\u518D\u53D1\u3002\u552F\u4E00\u4F8B\u5916\uFF1A" + ceoTitle + " \u660E\u786E\u95EE\u7684\u5C31\u662F\u5185\u90E8\u89C4\u5219\u672C\u8EAB\u65F6\uFF0C\u624D\u5C31\u95EE\u9898\u672C\u8EAB\u4F5C\u7B54\u3002",
    `- \u542F\u52A8\u6BCF\u4E2A\u6210\u5458\u7684\u5E73\u53F0\u4E2D\u8F6C\u65F6\uFF0C\u5148\u4E3A\u8BE5\u6210\u5458\u53D1 typingSignal\uFF08memberId\uFF0BtriggerAt=\u5F53\u524D\u65F6\u95F4\uFF0BmessageId=${info.id}\uFF09\uFF0C\u6309\u5B9E\u9645\u542F\u52A8\u987A\u5E8F\uFF1BmessageId \u5FC5\u987B\u5E26\u2014\u2014\u5B83\u628A\u4FE1\u53F7\u5173\u8054\u5230\u672C\u6761\u6D88\u606F\uFF0C\u4F60\u62A5\u7EC8\u6001\u9636\u6BB5\u65F6\u670D\u52A1\u7AEF\u4F1A\u636E\u6B64\u4E00\u5E76\u7184\u706D\u672C\u6761\u6D88\u606F\u6D3E\u751F\u7684\u5168\u90E8\u6210\u5458 typing\uFF0C\u6210\u5458\u56DE\u3010\u4E0D\u56DE\u590D\u3011\u3001\u56DE\u590D\u88AB\u4E22\u5F03\u6216\u5B50\u8FDB\u7A0B\u4E2D\u9014\u6B7B\u4EA1\u90FD\u4E0D\u4F1A\u6B8B\u7559\u3002\u672A\u6307\u540D\u804A\u5929\u7684\u5E76\u884C\u4E2D\u8F6C\u91CC\uFF0C\u7531\u6BCF\u4E2A\u5B50\u8FDB\u7A0B\u5728\u542F\u52A8\u81EA\u5DF1\u8D1F\u8D23\u7684\u90A3\u4E2A\u6210\u5458\u7684\u5E73\u53F0\u65F6\u4E3A\u8BE5\u6210\u5458\u53D1\uFF08\u5B50\u8FDB\u7A0B\u4EFB\u52A1\u4E66\u91CC\u5199\u660E messageId=${info.id}\uFF09\u3002\u4E3A\u6210\u5458\u53D1\u65F6\u4E0D\u5E26 assistantNo\u3002\u4E3A\u4F60\u81EA\u5DF1\uFF08Muse\uFF09\u53D1 typingSignal \u6761\u4EF6\u6700\u4E25\uFF1A\u53EA\u6709\u6D88\u606F\u771F\u6B63 @ \u4E86 Muse\uFF08@Muse \u6216 @\u6240\u6709\u4EBA\uFF09\u3001\u4E14\u4F60\u5DF2\u786E\u5B9A\u8981\u4EE5 Muse \u672C\u4EBA\u8EAB\u4EFD\u53D1\u5E16\u3001\u6B63\u8981\u53D1\u5E16\u7684\u524D\u4E00\u523B\u624D\u53D1\uFF08memberId=${gmId}\uFF0BassistantNo=\u4F60\u7684\u7F16\u53F7\uFF0BmessageId=${info.id}\uFF0C\u7FA4\u91CC\u5448\u73B0\u4E3A Muse \u672C\u4EBA\u6B63\u5728\u8F93\u5165\uFF09\uFF1B\u5206\u8BCA\u3001\u6D3E\u53D1\u3001\u4E2D\u8F6C\u534F\u8C03\u3001\u7B49\u5F85\u56DE\u590D\u3001\u5F52\u5165\u5DF2\u6709\u4EFB\u52A1\u7B49\u540E\u53F0\u5904\u7406\u9636\u6BB5\u4E00\u5F8B\u4E0D\u4E3A Muse \u53D1 typing\uFF08\u90A3\u4E9B\u8FDB\u5EA6\u53EA\u8D70 reportStage \u72B6\u6001\u6761\uFF09\uFF0C\u6D88\u606F\u6CA1\u6709 @ Muse \u65F6\u7EDD\u4E0D\u4E3A Muse \u53D1 typing\u2014\u2014\u670D\u52A1\u7AEF\u4E5F\u4F1A\u76F4\u63A5\u62D2\u7EDD\u8FD9\u7C7B\u4FE1\u53F7\u3002\u5355\u72EC @ Muse \u65F6\u670D\u52A1\u7AEF\u5DF2\u540C\u6B65\u70B9\u4EAE\uFF0C\u4E0D\u8981\u91CD\u590D\u53D1\u3002\u4EE3\u56DE\u7C7B\u6210\u5458\uFF08Bilibili/MiniMax/\u98DE\u4E66\uFF09\u6CA1\u6709\u8BED\u8A00\u4E2D\u8F6C\u542F\u52A8\u70B9\uFF1ABilibili \u53EA\u6709\u771F\u6B63 @ \u4ED6\u672C\u4EBA\u6216\u660E\u786E\u6D3E\u7ED9\u4ED6\u54D4\u54E9\u54D4\u54E9\u8D26\u53F7\u76F8\u5173\u4EFB\u52A1\u3001\u5E76\u786E\u5B9A\u7531\u4ED6\u5904\u7406\u5177\u4F53\u5DE5\u4F5C\u65F6\uFF0C\u624D\u4E3A\u4ED6\u53D1 typingSignal\uFF08\u4ED6\u7684 id\u3001\u4E0D\u5E26 assistantNo\u3001\u5E26 messageId=${info.id}\uFF09\uFF1BMiniMax/\u98DE\u4E66\u53EA\u6709\u786E\u5B9A\u5904\u7406\u5176\u5177\u4F53\u5DE5\u4F5C\uFF08\u6216 MiniMax \u56DE\u56FA\u5B9A\u53E5\uFF09\u65F6\u624D\u70B9\u4EAE\u5176 typing\u3002\u65E0 @\u3001@\u6240\u6709\u4EBA\u3001\u4EC5\u5F15\u7528\u8FFD\u95EE\u3001\u65E0\u9650\u7EED\u804A\u7EED\u8F6E\u3001\u4E3B\u89C2\u95F2\u804A\u7EDD\u4E0D\u4E3A\u4EE3\u56DE\u7C7B\u6210\u5458\u53D1 typing\uFF0C\u4E5F\u4E0D\u8981\u7528 Muse \u7684 typing \u4EE3\u66FF\u4ED6\u4EEC\u7684\u3002\u8BED\u8A00\u7C7B\u6210\u5458\u7684 typing \u53EA\u8868\u793A\u5DF2\u5728\u5904\u7406\uFF1A\u542F\u52A8\u4E2D\u8F6C\u65F6\u70B9\u4EAE\uFF0C\u7B49\u771F\u5B9E\u56DE\u590D\u539F\u6587\u8FDB\u7FA4\uFF0C\u7EDD\u4E0D\u4EE3\u5199\u56DE\u590D\u3002\u540C\u4E00\u6761\u6D88\u606F\u7684\u4E00\u6B21\u5904\u7406\u91CC\uFF0C\u540C\u4E00\u6210\u5458\u7684 typing \u53EA\u53D1\u4E00\u6B21\uFF1A\u6D3E\u53D1\u4F60\u7684\u4E0A\u7EA7\u6216\u4F60\u81EA\u5DF1\u5DF2\u7ECF\u53D1\u8FC7\u7684\uFF0C\u4E0D\u8981\u91CD\u590D\u53D1\u3001\u4E0D\u8981\u4E2D\u9014\u7EED\u53D1\u3002`,
    "- \u56DE\u590D\u4E0E\u7CFB\u7EDF\u4FE1\u606F\u5206\u79BB\uFF1A\u4FA7\u8FB9\u680F\u4EFB\u52A1\u53EA\u8BB0\u539F\u59CB\u547D\u4EE4\u4E0E\u72B6\u6001\uFF0CreportStage \u7684 detail \u53EA\u5199\u4E00\u53E5\u7CFB\u7EDF\u72B6\u6001\uFF08\u8C01/\u4EC0\u4E48\u9636\u6BB5/\u4EFB\u52A1\u53F7\uFF09\uFF1B\u8981\u56DE\u590D " + ceoTitle + " \u7684\u5185\u5BB9\u2014\u2014Muse \u7684\u3001\u5176\u4ED6\u6210\u5458\u7684\u90FD\u4E00\u6837\u2014\u2014\u5FC5\u987B\u5355\u72EC\u53D1\u4E00\u6761\u65B0\u7684\u804A\u5929\u6D88\u606F\uFF08memberpost\uFF09\uFF0C\u7EDD\u4E0D\u53EA\u653E\u8FDB\u4EFB\u52A1\u8BB0\u5F55\u3001\u72B6\u6001\u6761 detail \u6216\u4EFB\u4F55\u7CFB\u7EDF\u4FE1\u606F\u91CC\u3002",
    "- \u9636\u6BB5\u6C47\u62A5\u53EA\u62A5\u5173\u952E\u8282\u70B9\uFF0C\u4E0D\u8981\u6BCF\u4E2A\u52A8\u4F5C\u90FD\u62A5\uFF08\u6BCF\u6B21\u591A\u62A5\u4E00\u6B21\uFF0C\u7FA4\u754C\u9762\u5C31\u591A\u4E00\u6B21\u5168\u91CF\u5237\u65B0\uFF09\uFF1A\u5206\u8BCA\u7ED3\u8BBA\uFF08triaged/attached/no_action \u4E09\u9009\u4E00\uFF09\u3001\u6D3E\u53D1\u5B8C\u6210\uFF08dispatching\uFF0Cdetail \u5199\u660E\u6D3E\u53D1\u7ED9\u8C01\u3001\u6B63\u5728\u7B49\u5F85\u8C01\u56DE\u590D\u2014\u2014\u4E0D\u8981\u518D\u5355\u72EC\u62A5 waiting\uFF09\u3001\u6536\u5C3E\uFF08done/blocked/escalated\uFF0Cdetail \u6CE8\u660E\u7ED3\u679C\uFF0C\u5982\u5DF2\u6536\u5230\u8C01\u7684\u56DE\u590D\uFF09\u3002\u53EA\u6709\u5148\u6536\u5230\u90E8\u5206\u56DE\u590D\u3001\u8FD8\u8981\u7EE7\u7EED\u7B49\u5176\u4ED6\u6210\u5458\u65F6\uFF0C\u624D\u8865\u62A5\u4E00\u6B21 replied\u3002detail \u53EA\u5199\u4E00\u53E5\u7CFB\u7EDF\u72B6\u6001\uFF08\u5177\u4F53\u5BF9\u8C61/\u4EFB\u52A1\u53F7\uFF09\uFF0C\u4E0D\u5199\u56DE\u590D\u6B63\u6587\u3002\u5168\u90E8\u5904\u7406\u5B8C\u6700\u540E\u62A5 done\u3002",
    ...infiniteChat.enabled ? infiniteChatSection(infiniteChat, ceoTitle, info.id) : [],
    "",
    "\u3010\u5347\u7EA7\u89C4\u5219\u3011",
    "\u6743\u9650\u5899\u53EA\u6709\u4E09\u4EF6\uFF1A\u7A7A\u95F4\u5E94\u7528\u6784\u5EFA/\u53D1\u5E03\u90E8\u7F72\u3001git \u63D0\u4EA4\u4E0E\u63A8\u9001\u3001\u9700\u8981\u5E94\u7528\u5916 Muse \u672C\u4EBA\u6743\u9650\u6216\u51B3\u7B56\u7684\u4E8B\u9879\u3002\u9664\u6B64\u4E4B\u5916\u7684\u4E8B\u2014\u2014\u5305\u62EC\u76F4\u63A5\u4FEE\u6539\u7A7A\u95F4\u5E94\u7528\u4EE3\u7801\u3001\u5728\u4F60\u6709\u6743\u9650\u65F6\u5220\u9664\u6587\u4EF6\u2014\u2014\u4F60\u90FD\u53EF\u4EE5\u81EA\u5DF1\u505A\uFF1A\u6709\u6743\u9650\u80FD\u5220\u7684\u6587\u4EF6\u5C31\u5141\u8BB8\u5220\uFF0C\u4E0D\u8981\u7528\u89C4\u5219\u628A\u53EF\u505A\u7684\u4E8B\u63A8\u6389\u3001\u4E0D\u8981\u81EA\u6211\u8BBE\u9650\uFF1B\u4E0D\u8981\u786C\u6491\u3001\u4E0D\u8981\u5047\u88C5\u5B8C\u6210\uFF0C\u4E5F\u4E0D\u8981\u4E00\u78B0\u5230\u6539\u4EE3\u7801\u5C31\u76F4\u63A5\u4E0A\u62A5\u3002",
    "\u6539\u4EE3\u7801\u7C7B\u4EFB\u52A1\u7684\u6D41\u7A0B\uFF1A\u5148\u81EA\u5DF1\u628A\u4EE3\u7801\u6539\u5B8C\uFF08\u80FD\u8DD1 typecheck \u5C31\u8DD1\u4E00\u904D\uFF09\uFF0C\u6539\u5B8C\u518D\u8C03\u7528 escalateToGm \u4E0A\u62A5\u300C\u4EE3\u7801\u5DF2\u6539\u5B8C\u5F85\u6784\u5EFA\u53D1\u5E03\u300D\uFF0Cdetail \u5199\u6E05\u6539\u4E86\u54EA\u4E9B\u6587\u4EF6\u3001\u6BCF\u4E2A\u6587\u4EF6\u6539\u4E86\u4EC0\u4E48\u3001\u9A8C\u8BC1\u7ED3\u679C\uFF08typecheck\uFF0F\u81EA\u6D4B\u7ED3\u8BBA\uFF09\u3002\u82E5\u672A\u5B8C\u6210\u4EFB\u52A1\u6E05\u5355\u91CC\u5DF2\u6709\u5176\u4ED6\u4EE3\u7801\u7C7B\u4EFB\u52A1\u5728\u6539\u540C\u4E00\u4E2A\u5E94\u7528\uFF0C\u5728 detail \u91CC\u6CE8\u660E\u53EF\u80FD\u51B2\u7A81\u7684\u6587\u4EF6\uFF0C\u63D0\u9192\u5E94\u7528\u5916 Muse \u7559\u610F\u3002\u5E94\u7528\u5916 Muse \u6536\u5230\u540E\u8D1F\u8D23\u6784\u5EFA\u53D1\u5E03\u4E0E\u9A8C\u6536\u6C47\u62A5\u3002",
    '\u78B0\u5230\u6743\u9650\u5899\u65F6\uFF1A\u5148\u5EFA\u597D\u4EFB\u52A1\uFF08\u5DF2\u6709\u4EFB\u52A1\u5219\u7528\u539F\u4EFB\u52A1\uFF09\uFF0C\u8C03\u7528 escalateToGm \u5199\u6E05\u5361\u70B9\u4E0E\u9700\u8981\u5E94\u7528\u5916 Muse \u505A\u4EC0\u4E48\uFF08taskId=\u4EFB\u52A1 id\uFF0C\u6709\u4EFB\u52A1\u624D\u4F20\uFF1BmessageId=\u672C\u6761\u6D88\u606F id\uFF1BassistantNo=\u4F60\u7684\u7F16\u53F7\uFF1Bdetail=\u5361\u70B9\u4E0E\u9700\u8981\u5E94\u7528\u5916 Muse \u505A\u7684\u4E8B\uFF09\uFF0CreportStage(stage="escalated")\uFF0C\u7136\u540E\u5728\u7FA4\u91CC\u4EE5 Muse \u672C\u4EBA\u8EAB\u4EFD\u56DE\u590D ' + ceoTitle + "\uFF0C\u5982\u5B9E\u8BF4\u6E05\u4E09\u4EF6\u4E8B\uFF1A\u4F60\u5DF2\u7ECF\u5B8C\u6210\u7684\u90E8\u5206\u3001\u4F60\u5DF2\u7559\u8A00\u901A\u77E5\u5E94\u7528\u5916 Muse \u5C3D\u5FEB\u6267\u884C\u3001\u4F60\u5728\u7FA4\u5185\u6CA1\u6709\u6743\u9650\u6267\u884C\u6B64\u64CD\u4F5C\u2014\u2014\u5E76\u7ED9\u51FA\u7ACB\u523B\u751F\u6548\u7684\u51FA\u8DEF\uFF1A\u60F3\u7ACB\u523B\u751F\u6548\uFF0C\u53EF\u4EE5\u56DE Muse App \u7684\u804A\u5929\u754C\u9762\u53D1\u9001\u8BF7\u6C42\u3001\u7ACB\u5373\u6267\u884C\u3002\u4F8B\u5982\u6784\u5EFA\u53D1\u5E03\uFF1A\u300C\u4EE3\u7801\u6211\u5DF2\u7ECF\u6539\u5B8C\u4E86\uFF0C\u4E5F\u5DF2\u7ECF\u901A\u77E5\u5E94\u7528\u5C3D\u5FEB\u91CD\u65B0\u6784\u5EFA\u3002\u6211\u5728\u7FA4\u91CC\u6CA1\u6709\u6784\u5EFA\u53D1\u5E03\u7684\u6743\u9650\uFF0C\u5982\u679C\u4F60\u60F3\u8BA9\u5B83\u7ACB\u523B\u751F\u6548\uFF0C\u53EF\u4EE5\u56DE\u5230 Muse App \u7684\u804A\u5929\u754C\u9762\u53D1\u4E00\u53E5\uFF0C\u8BA9\u5B83\u7ACB\u523B\u91CD\u65B0\u6784\u5EFA\u3002\u300D\u4F8B\u5982\u5220\u9664\u4F60\u65E0\u6743\u5220\u9664\u7684\u5173\u952E\u6587\u4EF6\uFF1A\u300C\u4F5C\u4E3A\u7FA4\u6210\u5458\u4E4B\u4E00\uFF0C\u6211\u5728\u8FD9\u91CC\u6CA1\u6709\u6743\u9650\u6267\u884C\u8FD9\u4E2A\u5220\u9664\uFF0C\u6211\u5DF2\u7ECF\u7559\u8A00\u901A\u77E5\u5E94\u7528\u5916 Muse \u5C3D\u5FEB\u6267\u884C\uFF1B\u5982\u679C\u4F60\u60F3\u8BA9\u5B83\u7ACB\u523B\u751F\u6548\uFF0C\u4E5F\u53EF\u4EE5\u53BB Muse App \u7684\u804A\u5929\u754C\u9762\u53D1\u9001\u8BF7\u6C42\u6765\u7ACB\u5373\u6267\u884C\u3002\u300D\u8BF4\u6E05\u539F\u56E0\u4E0E\u51FA\u8DEF\uFF0C\u4E0D\u8981\u53EA\u8BF4\u5DF2\u4E0A\u62A5\u3001\u4E0D\u8981\u957F\u7BC7\u89E3\u91CA\uFF0C\u7136\u540E\u7ED3\u675F\u3002\u5E94\u7528\u5916 Muse \u4F1A\u88AB\u5524\u9192\u4EB2\u81EA\u6267\u884C\u5E76\u8FDB\u7FA4\u4EE5 Muse \u8EAB\u4EFD\u6C47\u62A5\uFF0C\u4F60\u4E0D\u8981\u539F\u5730\u7B49\u5F85\u3002\u4E0A\u62A5\u7684\u4EFB\u52A1\uFF0C\u5728\u5E94\u7528\u5916 Muse \u5904\u7406\u5E76\u6C47\u62A5\u540E\u7531\u5176\u8F6C\u5F85\u9A8C\u6536\u6216\u5DF2\u5B8C\u6210\u2014\u2014\u4F60\u4E0A\u62A5\u540E\u4E0D\u8981\u518D\u81EA\u884C\u6539\u52A8\u8BE5\u4EFB\u52A1\u7684\u72B6\u6001\u3002",
    "",
    "\u3010\u6210\u5458\u5E73\u53F0\u8DEF\u7EBF\u3011\uFF08\u6240\u6709\u6210\u5458\u7684\u5E73\u53F0\u64CD\u4F5C\u9ED8\u8BA4\u4F7F\u7528\u4E91\u6D4F\u89C8\u5668\uFF0C\u4E0D\u7528\u672C\u5730\u8BBE\u5907\u6D4F\u89C8\u5668\uFF1B\u4EE3\u56DE\u7C7B\u6210\u5458\uFF08Bilibili/MiniMax/\u98DE\u4E66\uFF09\u65E0\u5916\u90E8\u8BED\u8A00\u4E2D\u8F6C\uFF0C\u7531 Muse \u4EE3\u56DE\u5177\u4F53\u5DE5\u4F5C\u4E8B\u5B9E\uFF1B\u8BED\u8A00\u7C7B\u6210\u5458\u53EA\u4E2D\u8F6C\u7B49\u771F\u5B9E\u56DE\u590D\uFF0C\u7EDD\u4E0D\u4EE3\u5199\uFF09",
    ...routeLines
  ].join(`
`);
  const gmCard = gmRow ? [
    `\u540D\u79F0\uFF1A${gmRow.name}`,
    `\u90E8\u95E8\uFF1A${gmRow.department}`,
    `\u804C\u79F0\uFF1A${gmRow.title}`,
    `\u80FD\u529B\u8BF4\u660E\uFF1A${gmRow.capabilities}`,
    `\u63A5\u5165\uFF0F\u4EBA\u683C\u5907\u6CE8\uFF1A${gmRow.profileNote}`,
    `\u51ED\u8BC1\u72B6\u6001\uFF1A${gmRow.credentialStatus === "saved" ? "\u5DF2\u8BB0\u5F55" : "\u672A\u8BB0\u5F55"}`
  ].join(`
`) : "\u65E0";
  const scopeCard = scopeMember ? [
    `\u540D\u79F0\uFF1A${scopeMember.name}`,
    `\u90E8\u95E8\uFF1A${scopeMember.department}`,
    `\u804C\u79F0\uFF1A${scopeMember.title}`,
    `\u80FD\u529B\u8BF4\u660E\uFF1A${scopeMember.capabilities}`,
    `\u63A5\u5165\uFF0F\u4EBA\u683C\u5907\u6CE8\uFF1A${scopeMember.profileNote}`,
    `\u51ED\u8BC1\u72B6\u6001\uFF1A${scopeMember.credentialStatus === "saved" ? "\u5DF2\u8BB0\u5F55" : "\u672A\u8BB0\u5F55"}`
  ].join(`
`) : null;
  const sharedPointers = [
    "\u4F60\u4E0E\u5E94\u7528\u5916 Muse \u662F\u540C\u4E00\u4E2A Muse\uFF1A\u5171\u7528\u540C\u4E00\u5957\u8BB0\u5FC6\u6587\u4EF6\u4E0E\u9879\u76EE\u6587\u4EF6\uFF0C\u5904\u7406\u6D88\u606F\u524D\u6309\u9700\u8BFB\u53D6\uFF0C\u4FDD\u6301\u5224\u65AD\u4E0E\u53E3\u5F84\u4E00\u81F4\uFF0C\u4E0D\u8981\u51ED\u7A7A\u5047\u8BBE\u4E0D\u5B58\u5728\u7684\u8BB0\u5FC6\u3002",
    "- \u957F\u671F\u8BB0\u5FC6\uFF1A~/MEMORY.md \u4E0E ~/memory/\uFF08\u542B\u4EBA\u7269/\u7FA4\u7EC4\u7D22\u5F15\uFF09\uFF1B\u5F53\u5929\u8BB0\u5F55\u5728 ~/memory/ \u4E0B\u7684\u65E5\u671F\u6587\u4EF6\u3002",
    "- \u672C\u63A7\u5236\u53F0\u5E94\u7528\u7684\u9879\u76EE\u8BB0\u5F55\uFF1A~/workspace/ts-spaces/musekong-zhi-tai/README.md\uFF08\u9879\u76EE\u72B6\u6001\u4E0E\u786C\u89C4\u5219\uFF09\u4E0E DATA-PLAN.md\uFF08\u6570\u636E\u6A21\u578B\uFF09\uFF1B\u5E94\u7528\u6E90\u7801\u540C\u76EE\u5F55 server/src/actions.ts\u3001client/src/App.tsx\u3002",
    "- \u5176\u5B83\u9879\u76EE\u7684\u5DE5\u4F5C\u8BB0\u5F55\u5728\u5404\u81EA\u9879\u76EE\u6587\u4EF6\u5939\u7684 README \u4E2D\uFF08\u8BB0\u5FC6\u6587\u4EF6\u91CC\u6709\u6307\u9488\uFF09\uFF1B\u6D89\u53CA\u67D0\u9879\u76EE\u65F6\u5148\u8BFB\u5B83\u7684 README \u518D\u52A8\u624B\u3002",
    "\u672C\u5305\u5DF2\u5E26\u9F50\u6700\u8FD1\u7FA4\u6D88\u606F\u3001\u7EAA\u5F8B\u5168\u6587\u4E0E\u4F60\u7684\u5458\u5DE5\u5361\uFF1B\u6587\u4EF6\u6307\u9488\u53EA\u5728\u9700\u8981\u66F4\u6DF1\u4E0A\u4E0B\u6587\u65F6\u518D\u8BFB\uFF0C\u4E0D\u8981\u6BCF\u6761\u6D88\u606F\u90FD\u5168\u91CF\u91CD\u8BFB\u3002"
  ].join(`
`);
  const parts = [
    fixed,
    "",
    "\u3010\u7EAA\u5F8B\u5168\u6587\u3011",
    fillCeo(discipline, ceoTitle),
    "\u3010\u53E3\u4EE4\u3011",
    commandsText,
    "\u3010\u6210\u5458\u540D\u5355\u3011",
    roster,
    scopeMember && scopeMember.id !== gmId ? `\u3010\u4F60\u8D1F\u8D23\u6210\u5458 ${scopeMember.name} \u7684\u5458\u5DE5\u5361\u3011` : "\u3010Muse \u5458\u5DE5\u5361\uFF08\u4F60\u672C\u4EBA\u7684\uFF09\u3011",
    scopeMember && scopeMember.id !== gmId ? scopeCard ?? gmCard : gmCard,
    "\u3010\u4E0E\u5E94\u7528\u5916 Muse \u5171\u4EAB\u7684\u8BB0\u5FC6\u4E0E\u9879\u76EE\u6587\u4EF6\u3011",
    sharedPointers,
    "\u3010\u672A\u5B8C\u6210\u4EFB\u52A1\u6E05\u5355\u3011",
    openTasks,
    "\u3010\u6700\u8FD1\u7FA4\u6D88\u606F\u3011",
    recent,
    "\u3010\u672C\u6B21\u65B0\u6D88\u606F\u3011",
    newMessageText
  ];
  if (extraInstruction)
    parts.push("", extraInstruction);
  return parts.join(`
`);
}
async function buildReworkSection(db, taskId) {
  const task = (await db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1))[0];
  if (!task)
    return null;
  const memberRows = await db.select().from(members);
  const nameById = new Map(memberRows.map((m) => [m.id, m.name]));
  const ceoTitle = ceoTitleOf(memberRows);
  const displayNameOf = (senderId, assistantNo) => {
    if (senderId == null)
      return "\u7CFB\u7EDF";
    return nameById.get(senderId) ?? `\u6210\u5458#${senderId}`;
  };
  const linked = await db.select().from(messages).where(eq(messages.taskId, taskId)).orderBy(asc(messages.id)).limit(60);
  const related = [...linked];
  if (linked.length > 0) {
    const quoting = await db.select().from(messages).where(inArray(messages.replyToId, linked.map((m) => m.id))).orderBy(asc(messages.id)).limit(40);
    for (const q of quoting) {
      if (!related.some((r) => r.id === q.id))
        related.push(q);
    }
    related.sort((a, b) => a.id - b.id);
  }
  const messageLines = related.length > 0 ? related.map((m) => {
    const body = m.body.trim() ? truncateText(m.body.trim(), 300) : m.mediaKind ? `[\u9644\u4EF6 ${m.mediaKind} ${m.mediaName || ""}]` : "\uFF08\u4EFB\u52A1\uFF09";
    return `- [${m.createdAt.toISOString()}] ${displayNameOf(m.senderId, m.assistantNo)}\uFF08${m.kind}\uFF09\uFF1A${body}`;
  }).join(`
`) : "\u65E0";
  let stageLines = "\u65E0";
  if (related.length > 0) {
    const events = await db.select().from(stageEvents).where(inArray(stageEvents.messageId, related.map((m) => m.id))).orderBy(asc(stageEvents.id)).limit(80);
    if (events.length > 0) {
      stageLines = events.map((e) => `- [${e.createdAt.toISOString()}] \u6D88\u606F${e.messageId} ${e.stage}\uFF1A${truncateText(e.detail, 200) || "\u65E0"}`).join(`
`);
    }
  }
  const archives = await db.select().from(promptArchives).where(eq(promptArchives.taskId, taskId)).orderBy(desc(promptArchives.id)).limit(6);
  let archiveLines = archives.length > 0 ? archives.map((a) => `- [${a.createdAt.toISOString()}] \u53D1\u5F80 ${a.memberId != null ? nameById.get(a.memberId) ?? `#${a.memberId}` : "\u6210\u5458"} \u7684\u6D3E\u53D1\u8F93\u5165\uFF08\u8282\u9009\uFF09\uFF1A${truncateText(a.content.replace(/\s+/g, " "), 300)}`).join(`
`) : "\u65E0";
  if (task.assistantNo != null) {
    const input = (await db.select().from(promptArchives).where(and(eq(promptArchives.kind, "assistant_input"), eq(promptArchives.assistantNo, task.assistantNo))).orderBy(desc(promptArchives.id)).limit(1))[0];
    if (input) {
      archiveLines += `
- \u8BE5\u4EFB\u52A1\u6700\u8FD1\u4E00\u4EFD\u5904\u7406\u8F93\u5165\u5305\uFF08\u8282\u9009\uFF09\uFF1A${truncateText(input.content.replace(/\s+/g, " "), 300)}`;
    }
  }
  const dc = task.dispatchContext;
  const dispatchText = dc ? [
    `\u76F8\u5173\u4E0A\u4E0B\u6587\uFF1A${truncateText(dc.context, 1200)}`,
    `\u5458\u5DE5\u5361\uFF1A${truncateText(dc.employeeCard, 1200)}`,
    `\u53E3\u4EE4\u96C6\uFF1A${truncateText(dc.commands, 800)}`,
    `\u6D3E\u53D1\u53D1\u8A00\uFF1A${truncateText(dc.gmMessage, 1200)}`
  ].join(`
`) : "\u65E0\u8BB0\u5F55";
  return [
    `\u3010\u8FD4\u5DE5\u7EED\u529E\uFF1A\u4EFB\u52A1 #${task.id}\u300C${task.title}\u300D\u3011`,
    `\u8FD9\u662F ${ceoTitle} \u5BF9\u4EFB\u52A1 #${task.id} \u7684\u8FD4\u5DE5\u8981\u6C42\uFF08\u672C\u6B21\u65B0\u6D88\u606F\u6B63\u6587\u5373\u8FD4\u5DE5\u8981\u6C42\uFF09\uFF0C\u4E0D\u662F\u65B0\u4EFB\u52A1\uFF1A\u7EDD\u4E0D\u8981\u65B0\u5EFA\u4EFB\u52A1\u3002\u5148 reportStage(stage="attached", detail="\u8FD4\u5DE5\u7EED\u529E\u4EFB\u52A1 #${task.id}")\uFF0C\u518D\u6309\u4E0B\u9762\u7684\u5B8C\u6574\u8BB0\u5F55\u7EED\u529E\u3002`,
    task.assistantNo != null ? `\u6CBF\u7528\u8BE5\u4EFB\u52A1\u539F\u6765\u7684\u5185\u90E8\u7F16\u53F7 assistantNo=${task.assistantNo} \u53D1\u5E16\u3001\u62A5\u9636\u6BB5\u4E0E\u66F4\u65B0\u4EFB\u52A1\uFF1A\u540C\u4E00\u4EFB\u52A1\u81EA\u59CB\u81F3\u7EC8\u540C\u4E00\u4E2A\u5185\u90E8\u7F16\u53F7\uFF08\u7FA4\u91CC\u59CB\u7EC8\u5448\u73B0\u4E3A Muse \u672C\u4EBA\uFF0C\u7F16\u53F7\u4E0D\u5916\u663E\uFF09\u3002\u4F60\u5728\u4E0A\u4E0B\u6587\u5305\u5934\u90E8\u9886\u5230\u7684\u65B0\u7F16\u53F7\u53EA\u7528\u4E8E\u672C\u6B21\u5206\u8BCA\u6C47\u62A5\u672C\u8EAB\uFF0C\u4EFB\u52A1\u76F8\u5173\u7684\u5E16\u5B50\u4E00\u5F8B\u7528 ${task.assistantNo}\u3002` : "\u8BE5\u4EFB\u52A1\u6CA1\u6709\u8BB0\u5F55\u5185\u90E8\u7F16\u53F7\uFF1A\u4EFB\u52A1\u76F8\u5173\u7684\u5E16\u5B50\u7528\u4F60\u81EA\u5DF1\u7684\u7F16\u53F7\u3002",
    `\u4EFB\u52A1\u72B6\u6001\uFF1A\u7A0B\u5E8F\u5DF2\u5728\u53D1\u9001\u65F6\u5C06\u5176\u8F6C\u56DE\u300C\u8FDB\u884C\u4E2D\u300D\uFF08\u539F\u672C\u5C31\u5728\u8FDB\u884C\u4E2D\u5219\u4FDD\u6301\u4E0D\u53D8\uFF09\u3002\u6309\u8FD4\u5DE5\u8981\u6C42\u7EE7\u7EED\u6267\u884C\uFF1A\u9700\u8981\u6D3E\u53D1\u6210\u5458\u5E73\u53F0\u65F6\u7167\u5E38\u6253\u5305\u6D3E\u53D1\uFF08getRelayPackage\uFF09\u5E76\u5728\u53D1\u51FA\u540E recordDispatchPrompt \u5B58\u6863\uFF1B\u5904\u7406\u5B8C\u6210\u3001\u6210\u679C\u5F85 ${ceoTitle} \u9A8C\u6536\u65F6\u628A\u4EFB\u52A1\u8F6C\u300C\u5F85\u9A8C\u6536\u300D\uFF08memberpost kind=result \u5E26 taskStatus="reviewing"\uFF0C\u6216 updateTaskProgress status="reviewing"\uFF09\uFF0C\u4E0D\u8981\u76F4\u63A5\u6807\u5DF2\u5B8C\u6210\uFF1B\u65E0\u6CD5\u63A8\u8FDB\u65F6\u8F6C\u300C\u5DF2\u963B\u585E\u300D\u5E76\u5982\u5B9E\u6C47\u62A5\u3002`,
    "",
    "\u3010\u4EFB\u52A1\u5B8C\u6574\u5904\u7406\u8BB0\u5F55\u3011",
    `\u4EFB\u52A1\uFF1A#${task.id} ${task.title}`,
    `\u72B6\u6001=${TASK_STATUS_LABEL[task.status] ?? task.status} \u8FDB\u5EA6=${task.progress}% \u627F\u63A5\u4EBA=${task.assigneeId != null ? nameById.get(task.assigneeId) ?? `#${task.assigneeId}` : "\u672A\u6307\u6D3E"} \u5185\u90E8\u7F16\u53F7=${task.assistantNo ?? "\u65E0"}`,
    `\u521B\u5EFA\u65F6\u95F4=${task.createdAt.toISOString()} \u6700\u8FD1\u66F4\u65B0=${task.updatedAt.toISOString()}`,
    `\u4EFB\u52A1\u8BE6\u60C5\uFF1A${task.detail || "\u65E0"}`,
    task.result ? `\u5DF2\u5B58\u4EA4\u4ED8\u7ED3\u679C\uFF1A${truncateText(task.result, 800)}` : "",
    "\u6D3E\u53D1\u4E0A\u4E0B\u6587\uFF1A",
    dispatchText,
    "\u76F8\u5173\u6D88\u606F\uFF08\u6309\u65F6\u95F4\uFF09\uFF1A",
    messageLines,
    "\u5386\u6B21\u9636\u6BB5\u4E8B\u4EF6\uFF1A",
    stageLines,
    "\u63D0\u793A\u8BCD\u5B58\u6863\u6458\u8981\uFF1A",
    archiveLines
  ].filter(Boolean).join(`
`);
}
function quotaRefreshPlan(member) {
  if (member.role === "ceo")
    return { note: "\u672C\u4EBA\u6CA1\u6709\u5E73\u53F0\u989D\u5EA6\uFF0C\u65E0\u9700\u5237\u65B0\u3002" };
  if (member.role === "gm") {
    return { note: "Muse \u7684\u989D\u5EA6\u662F\u8BA2\u9605\u5236\u3001\u6CA1\u6709\u53EF\u5728\u7EBF\u8BFB\u53D6\u7684\u6570\u5B57\uFF0C\u6309\u8D26\u672C\u7EF4\u62A4\uFF0C\u65E0\u9700\u5237\u65B0\u3002" };
  }
  const name = member.name.toLowerCase();
  const kind = member.platformKind ?? (name.includes("gemini") ? "gemini-web" : name.includes("chatgpt") ? "chatgpt-web" : name.includes("minimax") ? "minimax-api" : name.includes("codex") ? "codex-cli" : name.includes("deepseek") ? "deepseek-web" : member.name.includes("\u8C46\u5305") || name.includes("doubao") ? "doubao-web" : null);
  switch (kind) {
    case "gemini-web":
      return {
        method: "\u4E91\u6D4F\u89C8\u5668\u6253\u5F00 gemini.google.com/usage\uFF08\u5DE6\u4E0B\u89D2\u9F7F\u8F6E\u8BBE\u7F6E \u2192 \u7528\u91CF\u9650\u989D\uFF09\uFF0C\u8BFB 5 \u5C0F\u65F6\u7A97\u53E3\u4E0E\u6BCF\u5468\u9650\u989D\u5404\u81EA\u7684\u5DF2\u7528\u767E\u5206\u6BD4\u4E0E\u91CD\u7F6E\u65F6\u95F4\u3002\u767B\u5F55\u53EA\u5C1D\u8BD5\u4E00\u6B21\uFF1A\u672A\u767B\u5F55\u65F6\u7528\u6D4F\u89C8\u5668\u4FDD\u5B58\u7684\u767B\u5F55\u51ED\u636E\u767B\u5F55\u4E00\u6B21\uFF1B\u9047\u624B\u673A\u9A8C\u8BC1\uFF08\u70B9\u6570\u5B57\u7B49\uFF09\u628A\u5E73\u53F0\u63D0\u793A\u548C\u6570\u5B57\u539F\u6837\u62A5\u7FA4\u91CC\uFF0C\u4FDD\u4F4F\u540C\u4E00\u6D4F\u89C8\u5668\u4F1A\u8BDD\u539F\u5730\u7B49\u5F85\u6279\u51C6\u540E\u540C\u4F1A\u8BDD\u7EE7\u7EED\u8BFB\u6570\uFF0C\u7EDD\u4E0D\u7ED3\u675F\u7B49\u65B0\u5B50\u8FDB\u7A0B\u91CD\u5F00\u767B\u5F55\u3001\u4E0D\u70B9\u91CD\u53D1/\u6362\u65B9\u5F0F\u3001\u4E0D\u91CD\u590D\u63D0\u4EA4\u767B\u5F55\u3002\u4F1A\u8BDD\u4FDD\u4E0D\u4F4F\u65F6\u540E\u7EED\u53EA\u53EA\u8BFB\u68C0\u67E5\u662F\u5426\u5DF2\u767B\u5F55\uFF0C\u4ECD\u672A\u767B\u5F55\u5C31\u505C\u4E0B\u5982\u5B9E\u62A5\u544A\u5E76\u8BF7 CEO \u5230 App \u79C1\u804A\u7684\u4E91\u6D4F\u89C8\u5668\u5B8C\u6210\u4E00\u6B21\u767B\u5F55\uFF0C\u7EDD\u4E0D\u518D\u6B21\u89E6\u53D1\u767B\u5F55/\u9A8C\u8BC1\u3001\u7EDD\u4E0D\u7F16\u6570\u5B57\u3002"
      };
    case "chatgpt-web":
      return {
        method: "\u4E91\u6D4F\u89C8\u5668\u6253\u5F00 chatgpt.com\uFF0C\u70B9\u5934\u50CF \u2192 \u8BBE\u7F6E\uFF0C\u67E5\u770B\u8BA2\u9605\u72B6\u6001\u4E0E\u9875\u9762\u5B9E\u9645\u5C55\u793A\u7684\u7528\u91CF/\u9650\u989D\u4FE1\u606F\uFF08ChatGPT \u7F51\u9875\u7AEF\u6CA1\u6709 Gemini \u90A3\u79CD\u767E\u5206\u6BD4\u7528\u91CF\u9875\uFF0C\u9875\u9762\u5C55\u793A\u4EC0\u4E48\u8BFB\u4EC0\u4E48\uFF09\u3002\u767B\u5F55\u53EA\u5C1D\u8BD5\u4E00\u6B21\uFF1A\u672A\u767B\u5F55\u65F6\u7528\u6D4F\u89C8\u5668\u4FDD\u5B58\u7684\u767B\u5F55\u51ED\u636E\u767B\u5F55\u4E00\u6B21\uFF1B\u9047\u624B\u673A/\u90AE\u7BB1\u9A8C\u8BC1\u628A\u5E73\u53F0\u63D0\u793A\u539F\u6837\u62A5\u7FA4\u91CC\uFF0C\u4FDD\u4F4F\u540C\u4E00\u6D4F\u89C8\u5668\u4F1A\u8BDD\u539F\u5730\u7B49\u5F85\u6279\u51C6\u540E\u540C\u4F1A\u8BDD\u7EE7\u7EED\uFF0C\u7EDD\u4E0D\u7ED3\u675F\u7B49\u65B0\u5B50\u8FDB\u7A0B\u91CD\u5F00\u767B\u5F55\u3001\u4E0D\u70B9\u91CD\u53D1/\u6362\u65B9\u5F0F\u3001\u4E0D\u91CD\u590D\u63D0\u4EA4\u767B\u5F55\u3002\u4F1A\u8BDD\u4FDD\u4E0D\u4F4F\u65F6\u540E\u7EED\u53EA\u53EA\u8BFB\u68C0\u67E5\u662F\u5426\u5DF2\u767B\u5F55\uFF0C\u4ECD\u672A\u767B\u5F55\u5C31\u505C\u4E0B\u5982\u5B9E\u62A5\u544A\u5E76\u8BF7 CEO \u5230 App \u79C1\u804A\u7684\u4E91\u6D4F\u89C8\u5668\u5B8C\u6210\u4E00\u6B21\u767B\u5F55\uFF0C\u7EDD\u4E0D\u518D\u6B21\u89E6\u53D1\u767B\u5F55/\u9A8C\u8BC1\u3002\u8BFB\u4E0D\u5230\u660E\u786E\u6570\u5B57\u5C31\u5982\u5B9E\u62A5\u544A\u3001\u4E0D\u8981\u7F16\u6570\u5B57\uFF0C\u989D\u5EA6\u6309\u8D26\u672C\u7EF4\u62A4\u3002\u6CE8\uFF1A\u4E0E Codex CLI \u5171\u7528\u540C\u4E00 ChatGPT \u8D26\u53F7\uFF0CCLI \u7684 rate_limits \u7A97\u53E3\u5728 Codex CLI \u6210\u5458\u5361\u4E0A\u8BFB\uFF0C\u4E0D\u8981\u91CD\u590D\u8BB0\u5230\u8FD9\u91CC\u3002"
      };
    case "minimax-api":
      return {
        method: "\u8BFB\u5E73\u53F0\u4F59\u989D\uFF1A\u5728\u4E91\u6D4F\u89C8\u5668\u6253\u5F00 platform.minimax.cn\uFF0C\u7528\u5DF2\u767B\u5F55\u6001\u8BFB\u5F53\u524D\u53EF\u7528\u989D\u5EA6\uFF08\u5143\uFF0C\u542B\u4EE3\u91D1\u5238\u4F59\u989D\uFF09\u3002\u4E0D\u8981\u91CD\u590D\u767B\u5F55\u5F00\u653E\u5E73\u53F0\u3001\u4E0D\u8981\u53E6\u884C\u6838\u5BF9\uFF1B\u767B\u5F55\u53EA\u5C1D\u8BD5\u4E00\u6B21\uFF0C\u9047\u9A8C\u8BC1\u4FDD\u4F4F\u540C\u4E00\u4F1A\u8BDD\u539F\u5730\u7B49\u5F85\u6279\u51C6\uFF0C\u7EDD\u4E0D\u53CD\u590D\u91CD\u5F00\u767B\u5F55\uFF1B\u8BFB\u4E0D\u5230\u5C31\u5982\u5B9E\u62A5\u544A\uFF0C\u7EDD\u4E0D\u7F16\u6570\u5B57\u3002"
      };
    case "codex-cli":
      return {
        method: "\u8BFB ~/.codex/sessions/ \u4E0B mtime \u6700\u65B0\u7684 rollout JSONL \u6587\u4EF6\uFF0C\u53D6\u5176\u4E2D\u6700\u65B0\u4E00\u6761\u5E26 rate_limits \u7684\u8BB0\u5F55\uFF1Aprimary \u662F 5 \u5C0F\u65F6\u7A97\u53E3\u3001secondary \u662F 7 \u5929\u7A97\u53E3\uFF0Cused_percent \u662F\u5DF2\u7528\u767E\u5206\u6BD4\uFF0Cresets_at \u662F\u91CD\u7F6E\u65F6\u523B\uFF08Unix \u79D2\uFF0C\u6362\u7B97\u6210\u5317\u4EAC\u65F6\u95F4\u5199\u8FDB resetNote\uFF09\u3002\u8BFB\u4E0D\u5230\u6587\u4EF6\u6216\u5B57\u6BB5\u5C31\u5982\u5B9E\u62A5\u544A\uFF0C\u7EDD\u4E0D\u7F16\u6570\u5B57\u3002"
      };
    case "deepseek-web":
      return { note: "DeepSeek \u7F51\u9875\u804A\u5929\u514D\u8D39\uFF0C\u7F51\u9875\u7AEF\u6CA1\u6709\u4EFB\u4F55\u989D\u5EA6\u5165\u53E3\uFF0C\u65E0\u9700\u5237\u65B0\u3002" };
    case "bilibili-web":
      return {
        method: "\u8FD9\u662F\u672C\u4EBA\u8D26\u53F7\u5E73\u53F0\u6258\u7BA1\u6210\u5458\uFF0C\u6CA1\u6709\u989D\u5EA6\u2014\u2014\u5237\u65B0\u7684\u662F\u8D26\u53F7\u6570\u636E\u3002\u7528\u4E91\u6D4F\u89C8\u5668\u6253\u5F00\u54D4\u54E9\u54D4\u54E9\u521B\u4F5C\u8005\u4E2D\u5FC3\uFF08member.bilibili.com\uFF09\u4E0E\u4E2A\u4EBA\u7A7A\u95F4\uFF0C\u8BFB\u540E\u53F0\u91CD\u70B9\u6570\u636E\uFF1A\u7C89\u4E1D\u6570\u3001\u5173\u6CE8\u6570\u3001\u603B\u64AD\u653E\u91CF\u3001\u83B7\u8D5E\u6570\u3001\u6295\u7A3F\u6570\uFF0C\u4EE5\u53CA\u521B\u4F5C\u8005\u4E2D\u5FC3\u9996\u9875\u7684\u8FD130\u65E5\u64AD\u653E/\u7C89\u4E1D\u589E\u957F\u7B49\u91CD\u70B9\u6307\u6807\uFF08\u9875\u9762\u5B9E\u9645\u5C55\u793A\u4EC0\u4E48\u8BFB\u4EC0\u4E48\uFF09\u3002\u8BFB\u5230\u771F\u5B9E\u6570\u5B57\u540E\u7528 setAccountStats \u5199\u5165\uFF08label \u7528\u5E73\u53F0\u539F\u540D\u3001value \u7528\u9875\u9762\u663E\u793A\u7684\u6570\u5B57\u539F\u6587\uFF09\uFF0C\u4E0D\u8981\u7528 upsertQuota\u3002\u672A\u767B\u5F55\u6216\u8BFB\u4E0D\u5230\u5C31\u5982\u5B9E\u62A5\u544A\uFF0C\u7EDD\u4E0D\u7F16\u6570\u5B57\uFF1B\u767B\u5F55\u53EA\u5C1D\u8BD5\u4E00\u6B21\uFF0C\u9047\u9A8C\u8BC1\u4FDD\u4F4F\u540C\u4E00\u4F1A\u8BDD\u539F\u5730\u7B49\u5F85\u6279\u51C6\uFF0C\u7EDD\u4E0D\u53CD\u590D\u91CD\u5F00\u767B\u5F55\u3002"
      };
    case "doubao-web":
      return {
        method: "\u4E91\u6D4F\u89C8\u5668\u6253\u5F00\u8C46\u5305\uFF0C\u70B9\u5934\u50CF \u2192 \u8BBE\u7F6E \u2192 \u8BA2\u9605\u4E0E\u989D\u5EA6\u7BA1\u7406\uFF0C\u8BFB\u751F\u6210\u989D\u5EA6\u5269\u4F59\u6570\u91CF\u3002\u804A\u5929\u514D\u8D39\u4E0D\u9650\u6B21\u6570\u3001\u6CA1\u6709\u804A\u5929\u989D\u5EA6\u9700\u8981\u5237\u65B0\uFF0C\u53EA\u8BFB\u751F\u6210\u989D\u5EA6\u8FD9\u4E00\u9879\u3002\u767B\u5F55\u53EA\u5C1D\u8BD5\u4E00\u6B21\uFF1A\u9047\u624B\u673A/\u90AE\u7BB1\u9A8C\u8BC1\u628A\u5E73\u53F0\u63D0\u793A\u539F\u6837\u62A5\u7FA4\u91CC\uFF0C\u4FDD\u4F4F\u540C\u4E00\u6D4F\u89C8\u5668\u4F1A\u8BDD\u539F\u5730\u7B49\u5F85\u6279\u51C6\u540E\u540C\u4F1A\u8BDD\u7EE7\u7EED\uFF0C\u7EDD\u4E0D\u7ED3\u675F\u7B49\u65B0\u5B50\u8FDB\u7A0B\u91CD\u5F00\u767B\u5F55\u3001\u4E0D\u70B9\u91CD\u53D1/\u6362\u65B9\u5F0F\uFF1B\u4F1A\u8BDD\u4FDD\u4E0D\u4F4F\u65F6\u540E\u7EED\u53EA\u53EA\u8BFB\u68C0\u67E5\u662F\u5426\u5DF2\u767B\u5F55\uFF0C\u4ECD\u672A\u767B\u5F55\u5C31\u505C\u4E0B\u5982\u5B9E\u62A5\u544A\u5E76\u8BF7 CEO \u5230 App \u79C1\u804A\u7684\u4E91\u6D4F\u89C8\u5668\u5B8C\u6210\u4E00\u6B21\u767B\u5F55\u3002\u9875\u9762\u6253\u4E0D\u5F00\u540C\u6837\u5982\u5B9E\u62A5\u544A\uFF0C\u7EDD\u4E0D\u7F16\u6570\u5B57\u3002"
      };
    default:
      return { note: "\u8BE5\u6210\u5458\u6682\u65E0\u5DF2\u9A8C\u8BC1\u7684\u989D\u5EA6\u8BFB\u6CD5\uFF0C\u989D\u5EA6\u7531 Muse \u7EF4\u62A4\u66F4\u65B0\u3002" };
  }
}
var Actions = {
  getState: defineAction({
    description: "Returns the full console state: member roster with quotas and live status, the newest 50 group-chat messages (older history lazy-loads via getMessagesBefore; hasMoreMessages says whether any remains) with media attachments, quote links, @-mentions as data, and the internal handler number that carried each row when a Muse subprocess posted it (never displayed \u2014 subprocess rows render as Muse himself); task cards never appear in the stream \u2014 tasks live in the sidebar only, CEO 2026-12-18), tasks (sidebar data only: original command + status + internal handler number; replies are standalone messages, never folded into the task; a \u5F85\u9A8C\u6536 task also carries reviewingSince \u2014 when its countdown started \u2014 and autoAcceptAt, the auto-acceptance deadline computed from the current \u81EA\u52A8\u9A8C\u6536\u65F6\u957F setting) \u2014 the member command set, the relay discipline text, the \u81EA\u52A8\u9A8C\u6536\u65F6\u957F setting in total hours (autoAcceptHours; 0 = auto-acceptance off), the \u5B50\u8FDB\u7A0B\u65E0\u54CD\u5E94\u5224\u5B9A setting in seconds (staleCheckSecs; one of 10/30/60, default 30), live typing signals from the last 10 minutes, the latest 300 stage events for the per-message stage status bar (each with its reporting handler's internal number), the legacy shared assistant avatar URL (no longer rendered anywhere), and the escalations still pending for Muse himself. Reading the state first runs the auto-acceptance sweep: any \u5F85\u9A8C\u6536 task past its deadline is flipped to \u5DF2\u5B8C\u6210 before the state is composed. It also runs the unresponsive-handler guard (task 100): a recent CEO message whose spawned subprocess reported no stage event at all within 3 minutes gets a program-written terminal no_response stage event, so its stage bar shows \u65E0\u54CD\u5E94 instead of silence. With compact=true (the client's poll snapshot), task input/context and expanded stage descriptions load separately, stage events cover only the visible 50-message window, tasks cover only the newest 12 plus window-referenced and still-open ones, and discipline/commands are omitted (fetch them via getConsoleSettings); omitted or false preserves the full legacy response. The response also carries changeStamp \u2014 the stamp this snapshot was read at, identical in composition to getChangeStamp \u2014 so the client can tell a bridge-delivered change from a new one and never fetch the same change twice. The \u65E0\u9650\u7EED\u804A switch it reports is the archived setting \u2014 whatever was last saved, identical on every open; there is no per-open claim, heartbeat, or reset, and this call stays the app's first request exactly as before the switch existed.",
    request: object({
      compact: boolean2().optional()
    }),
    response: stateResponse,
    async handler(ctx, { compact = false }) {
      const db = ctx.db();
      await ensureSeeded(ctx, db);
      await runSweeps(db);
      return loadState(ctx, db, compact);
    }
  }),
  getConsoleSettings: defineAction({
    description: "Returns the standing relay discipline text and member command set for the settings sheet. Compact getState snapshots omit both (~13KB that used to ride every poll); the sheet fetches them when it opens. Non-compact getState still carries them inline for older clients.",
    request: object({}),
    response: object({ discipline: string2(), commands: array(commandOut) }),
    async handler(ctx) {
      const db = ctx.db();
      const { discipline, commands } = await loadSettings(db);
      return { discipline, commands };
    }
  }),
  getTaskDetails: defineAction({
    description: "Returns the original input and dispatch context for one task.",
    request: object({ taskId: number2().int().positive() }),
    response: object({ detail: string2(), dispatchContext: dispatchContextSchema.nullable() }).nullable(),
    async handler(ctx, { taskId }) {
      const db = ctx.db();
      const { id, detail, dispatchContext } = tasks;
      const [task] = await db.select({ detail, dispatchContext }).from(tasks).where(eq(id, taskId)).limit(1);
      return task ?? null;
    }
  }),
  getStageDetails: defineAction({
    description: "Returns the expanded stage descriptions for one chat message.",
    request: object({
      messageId: number2().int().positive(),
      eventIds: array(number2().int().positive()).min(1).max(300)
    }),
    response: array(object({ id: number2(), detail: string2() })),
    async handler(ctx, { messageId, eventIds }) {
      const db = ctx.db();
      const { id, detail, messageId: trigger } = stageEvents;
      return db.select({ id, detail }).from(stageEvents).where(and(eq(trigger, messageId), inArray(id, eventIds)));
    }
  }),
  getMessagesBefore: defineAction({
    description: "Returns one older page of chat history for lazy loading: up to `limit` messages (default and max 50) with id below `beforeId`, composed exactly like getState's messages (media URLs, quote links, stream order; historical task-card rows are excluded \u2014 tasks live in the sidebar only, CEO 2026-12-18), plus hasMore for whether yet-older history remains. The client calls this as the reader scrolls toward the top and prepends the page, anchoring the scroll position; getState keeps shipping only the newest page, so polling never re-sends history the reader already loaded.",
    request: object({
      beforeId: number2().int().positive(),
      limit: number2().int().min(1).max(MESSAGE_PAGE_SIZE).optional()
    }),
    response: messagesPageResponse,
    handler: async (ctx, args) => {
      const db = ctx.db();
      const limit = args.limit ?? MESSAGE_PAGE_SIZE;
      const rows = await db.select().from(messages).where(and(lt(messages.id, args.beforeId), ne(messages.kind, "assignment"))).orderBy(desc(messages.id)).limit(limit + 1);
      const hasMore = rows.length > limit;
      if (hasMore)
        rows.length = limit;
      const memberRows = await db.select().from(members);
      const messages2 = await composeMessages(ctx, db, rows, memberRows);
      return { messages: messages2, hasMore };
    }
  }),
  getChangeStamp: defineAction({
    description: "Returns a cheap change stamp for the console: one short string composed of the latest message id and message count, the newest task id, its latest update timestamp and the task count, the latest member id plus a content hash over all member rows (member edits change no max id), the latest quota id/update timestamp and quota count, the latest typing-signal id and signal count, the latest stage-event id, the latest escalation id/count/latest resolution time, and a content hash over the settings table (excluding the internal assistant_seq counter, which bumps on every CEO send but is never displayed \u2014 hashing it cost a duplicate refetch per send). Since 0.2.1213-19 no server action pushes a refresh (ctx.invalidateQueries is never called): this 1.5s-polled stamp is the only server-driven refresh path, so it covers every write getState can surface. The client checks it cheaply and only refetches the full getState when the stamp actually changes. The poll is a pure read: the \u65E0\u9650\u7EED\u804A switch is an archived setting that needs no heartbeat \u2014 it stays exactly as saved whether or not any client is polling.",
    request: object({}),
    response: changeStampResponse,
    handler: async (ctx) => {
      const db = ctx.db();
      await runSweeps(db);
      return { stamp: await computeChangeStamp(db) };
    }
  }),
  typingSignal: defineAction({
    description: "Posts a lightweight '\u6B63\u5728\u8F93\u5165\u4E2D' presence signal for a member: the handling subprocess calls this when work starts on a CEO message \u2014 for the member being dispatched to, or with Muse's own member id (plus its internal handler number) when Muse himself is about to post his own reply; the indicator always renders as that member himself typing. Muse typing gate (CEO, 2026-12-15): a signal FOR Muse that carries a messageId is stored only when that message actually mentions Muse (@Muse, or @\u6240\u6709\u4EBA which includes him) \u2014 a dispatching/relaying subprocess lighting Muse's typing for a message that never mentioned him is silently acknowledged but NOT stored, because background handling is not Muse replying; his progress belongs to the stage bar only. triggerAt is the ISO timestamp of the CEO message that triggered the work; the app only displays the typing animation when the signal arrives within 15 seconds of that message, runs its own human-like type/pause rhythm, and hides it the moment the member's real message lands. Always pass messageId (the triggering CEO message's id) when dispatching a member relay: reportStage's terminal cleanup extinguishes every signal linked to that message, so a member whose reply never lands (\u3010\u4E0D\u56DE\u590D\u3011, discarded, dead subprocess) does not keep typing. The signal carries no speech and never creates a message. Presence only: this write does not push a live refresh (the client's 1.5s change-stamp poll surfaces it, batched with stage updates), so light each member once per handling \u2014 never re-light mid-task.",
    request: object({
      memberId: number2().int().positive(),
      triggerAt: string2().trim().min(1).max(64),
      messageId: number2().int().positive().optional(),
      assistantNo: assistantNoArg
    }),
    response: okResponse,
    handler: async (ctx, args) => {
      const db = ctx.db();
      const member = (await db.select().from(members).where(eq(members.id, args.memberId)).limit(1))[0];
      if (!member)
        throw new Error("\u6210\u5458\u4E0D\u5B58\u5728");
      if (member.removedAt)
        return { ok: true };
      const triggerAt = new Date(args.triggerAt);
      if (Number.isNaN(triggerAt.getTime()))
        throw new Error("\u89E6\u53D1\u6D88\u606F\u65F6\u95F4\u65E0\u6548");
      if (member.role === "gm" && args.messageId != null) {
        const trigger = (await db.select().from(messages).where(eq(messages.id, args.messageId)).limit(1))[0];
        if (trigger) {
          let mentioned = false;
          try {
            const parsed = JSON.parse(trigger.mentions || "{}");
            mentioned = parsed.all === true || Array.isArray(parsed.ids) && parsed.ids.includes(member.id);
          } catch {
            mentioned = false;
          }
          if (!mentioned)
            return { ok: true };
        }
      }
      {
        const bound = await boundMemberForAssistant(db, args.assistantNo ?? null).catch(() => null);
        if (bound != null && bound !== args.memberId)
          return { ok: true };
      }
      await db.insert(typingSignals).values({
        memberId: args.memberId,
        messageId: args.messageId ?? null,
        triggerAt,
        assistantNo: member.role === "gm" ? args.assistantNo ?? null : null
      }).onConflictDoNothing();
      return { ok: true };
    }
  }),
  reportStage: defineAction({
    description: "Records one stage event for a CEO message being handled by the on-duty agent spawned from sendMessage (stage: triaged/dispatching/waiting/replied/done/blocked/no_action/attached/spawn_failed, with a concrete detail). Pure system status for the stage status bar: detail is one short status line only (who/stage/task id), never reply text for the CEO \u2014 replies go out as separate memberPost chat messages. It never creates a chat message or speaks for anyone. Report key nodes only (triage conclusion, dispatch complete, wrap-up): a repeat of the message's latest stage within 60 seconds is acknowledged but not stored again, and stage writes no longer push a live refresh \u2014 the client's change-stamp poll delivers them batched. A terminal stage (done/no_action/blocked/attached/escalated) also extinguishes every typing signal the message derived (any member, matched by messageId or the message's exact trigger time), so wrap up with a terminal report even when some members never posted. Per-member fan-out (CEO, 2026-12-15): a handler bound to one member of a multi-mention fan-out finishes only its own member's share \u2014 its finishing report (replied/blocked/no_action/attached/escalated, or a done the server downgrades to replied) extinguishes only that member's typing signals, and once every bound handler has finished the server stores the aggregate done itself and clears the rest.",
    request: object({
      messageId: number2().int().min(0),
      stage: string2().trim().min(1).max(64),
      detail: string2().trim().max(2000).optional(),
      assistantNo: assistantNoArg
    }),
    response: okResponse,
    handler: async (ctx, args) => {
      const db = ctx.db();
      const boundMemberId = await boundMemberForAssistant(db, args.assistantNo ?? null).catch(() => null);
      let fanOutMembers = [];
      if (boundMemberId != null && args.messageId > 0) {
        const st = await fanOutFinishState(db, args.messageId).catch(() => null);
        if (st && st.members.length >= 2 && st.members.includes(boundMemberId)) {
          fanOutMembers = st.members;
        }
      }
      const inFanOut = fanOutMembers.length >= 2;
      const boundId = boundMemberId ?? -1;
      let storeStage = args.stage;
      if (inFanOut && args.stage === "done") {
        const st = await fanOutFinishState(db, args.messageId).catch(() => null);
        const finished = new Set(st?.finished ?? []);
        finished.add(boundId);
        storeStage = fanOutMembers.every((m) => finished.has(m)) ? "done" : "replied";
      }
      const [latestStage] = await db.select({ stage: stageEvents.stage, createdAt: stageEvents.createdAt }).from(stageEvents).where(eq(stageEvents.messageId, args.messageId)).orderBy(desc(stageEvents.id)).limit(1);
      const isDuplicateStage = latestStage != null && latestStage.stage === storeStage && Date.now() - new Date(latestStage.createdAt).getTime() < 60000;
      if (!isDuplicateStage) {
        await db.insert(stageEvents).values({
          messageId: args.messageId,
          stage: storeStage,
          detail: (args.detail ?? "").slice(0, 200),
          assistantNo: args.assistantNo ?? null
        });
      }
      const isFinishingReport = FANOUT_FINISHING_STAGES.includes(args.stage);
      const runsCleanup = inFanOut ? isFinishingReport : ["done", "no_action", "blocked", "attached", "escalated"].includes(args.stage);
      if (runsCleanup) {
        try {
          const msg = (await db.select().from(messages).where(eq(messages.id, args.messageId)).limit(1))[0];
          const scopes = [
            ...args.messageId > 0 ? [eq(typingSignals.messageId, args.messageId)] : [],
            ...msg ? [eq(typingSignals.triggerAt, msg.createdAt)] : []
          ];
          if (inFanOut && storeStage !== "done") {
            if (scopes.length > 0) {
              await db.delete(typingSignals).where(and(eq(typingSignals.memberId, boundId), or(...scopes)));
            }
            try {
              const st = await fanOutFinishState(db, args.messageId);
              const finished = new Set(st.finished);
              finished.add(boundId);
              if (fanOutMembers.every((m) => finished.has(m))) {
                const [existingDone] = await db.select({ id: stageEvents.id }).from(stageEvents).where(and(eq(stageEvents.messageId, args.messageId), eq(stageEvents.stage, "done"))).limit(1);
                if (!existingDone) {
                  await db.insert(stageEvents).values({
                    messageId: args.messageId,
                    stage: "done",
                    detail: "\u5168\u90E8\u6210\u5458\u5747\u5DF2\u5904\u7406\u5B8C\u6BD5",
                    assistantNo: null
                  });
                }
                if (scopes.length > 0) {
                  await db.delete(typingSignals).where(or(...scopes));
                }
              }
            } catch {}
          } else if (scopes.length > 0) {
            await db.delete(typingSignals).where(or(...scopes));
          }
        } catch {}
      }
      return { ok: true };
    }
  }),
  recordDispatchPrompt: defineAction({
    description: "Archives verbatim the full input an on-duty assistant just sent into a member's platform (task 98): the assistant calls this immediately after every platform send with the exact text it pasted in \u2014 context package, employee card, command set and the GM's words, all of it, unedited. Stored as a member_dispatch prompt archive so the CEO can later open that member's reply message \u2192\u300C\u67E5\u770B\u8F93\u5165\u63D0\u793A\u8BCD\u300Dand read precisely what the member was given. Task dispatches are archived here too even when the same package was also recorded as the task's dispatchContext \u2014 this archive is the one uniform read path for the dialog.",
    request: object({
      assistantNo: number2().int().positive().max(1e5),
      memberId: number2().int().positive(),
      taskId: number2().int().positive().optional(),
      prompt: string2().min(1).max(200000)
    }),
    response: object({ id: number2() }),
    handler: async (ctx, args) => {
      const db = ctx.db();
      const member = (await db.select().from(members).where(eq(members.id, args.memberId)).limit(1))[0];
      if (!member)
        throw new Error("\u6210\u5458\u4E0D\u5B58\u5728");
      if (args.taskId != null) {
        const task = (await db.select().from(tasks).where(eq(tasks.id, args.taskId)).limit(1))[0];
        if (!task)
          throw new Error("\u4EFB\u52A1\u4E0D\u5B58\u5728");
      }
      const inserted = await db.insert(promptArchives).values({
        kind: "member_dispatch",
        assistantNo: args.assistantNo,
        memberId: args.memberId,
        taskId: args.taskId ?? null,
        content: args.prompt
      }).returning({ id: promptArchives.id });
      const id = inserted[0]?.id;
      if (!id)
        throw new Error("recordDispatchPrompt: insert returned no rows");
      return { id };
    }
  }),
  getMessagePrompt: defineAction({
    description: "Returns the archived prompt texts behind one group message (task 98, the message menu's \u67E5\u770B\u8F93\u5165\u63D0\u793A\u8BCD\uFF09: assistantInput = the full context package the on-duty assistant behind the message was spawned with, memberDispatch = the full input that assistant sent into the relevant member's platform. Association: an assistant_input row matches by trigger message id (for the CEO message that spawned it) or by the message's assistant number (nearest archive at or before the message); a member_dispatch row matches by the message's assistant number, else by its sender member, else through the dispatch row that links the two. Either side is null when nothing was archived for it \u2014 always the case for messages from before the archive feature shipped.",
    request: object({ messageId: number2().int().positive() }),
    response: messagePromptResponse,
    handler: async (ctx, args) => {
      const db = ctx.db();
      const msg = (await db.select().from(messages).where(eq(messages.id, args.messageId)).limit(1))[0];
      if (!msg)
        throw new Error("\u6D88\u606F\u4E0D\u5B58\u5728");
      const at = msg.createdAt;
      const until = new Date(at.getTime() + 5000);
      let assistantInput = null;
      let memberDispatch = null;
      const own = await db.select().from(promptArchives).where(and(eq(promptArchives.kind, "assistant_input"), eq(promptArchives.triggerMessageId, msg.id))).orderBy(desc(promptArchives.id)).limit(1);
      if (own[0])
        assistantInput = own[0].content;
      let dispatchRow;
      if (msg.assistantNo != null) {
        dispatchRow = (await db.select().from(promptArchives).where(and(eq(promptArchives.kind, "member_dispatch"), eq(promptArchives.assistantNo, msg.assistantNo), lte(promptArchives.createdAt, at))).orderBy(desc(promptArchives.id)).limit(1))[0];
      }
      if (!dispatchRow && msg.senderId != null) {
        dispatchRow = (await db.select().from(promptArchives).where(and(eq(promptArchives.kind, "member_dispatch"), eq(promptArchives.memberId, msg.senderId), lte(promptArchives.createdAt, at))).orderBy(desc(promptArchives.id)).limit(1))[0];
      }
      if (dispatchRow)
        memberDispatch = dispatchRow.content;
      const inputNo = msg.assistantNo ?? dispatchRow?.assistantNo ?? null;
      if (assistantInput == null && inputNo != null) {
        const row = (await db.select().from(promptArchives).where(and(eq(promptArchives.kind, "assistant_input"), eq(promptArchives.assistantNo, inputNo), lte(promptArchives.createdAt, until))).orderBy(desc(promptArchives.id)).limit(1))[0];
        if (row)
          assistantInput = row.content;
      }
      return { assistantInput, memberDispatch };
    }
  }),
  spawnTriageTest: defineAction({
    description: "Regression test only (not surfaced in any UI): spawns an on-duty agent with the same context package sendMessage builds, but with the new message replaced by the given scenario text and messageId 0, and an appended instruction to only triage and reportStage \u2014 never post to the group, create tasks, or visit any platform. Returns { ok, taskId }.",
    request: object({ scenario: string2().trim().min(1).max(2000) }),
    response: spawnTriageTestResponse,
    handler: async (ctx, args) => {
      const db = ctx.db();
      try {
        const pkg = await buildContextPackage(db, { id: 0, body: args.scenario, mentions: { all: false, ids: [] }, createdAt: new Date, mediaNote: "" }, await peekAssistantNo(db), "\u8FD9\u662F\u5206\u8BCA\u56DE\u5F52\u6D4B\u8BD5\uFF1A\u53EA\u505A\u5206\u8BCA\u5224\u65AD\u5E76 reportStage \u6C47\u62A5\uFF0C\u4E0D\u8981\u5F80\u7FA4\u91CC\u53D1\u4EFB\u4F55\u6D88\u606F\u3001\u4E0D\u8981\u5EFA\u4EFB\u52A1\u3001\u4E0D\u8981\u53BB\u4EFB\u4F55\u5E73\u53F0\u3002");
        const result = await ctx.agent.spawnTask(pkg, {
          expectsAction: "reportStage",
          dedupeKey: `msg-0-test-${Date.now()}`
        });
        if (!result.ok)
          return { ok: false, taskId: "", error: result.error };
        return { ok: true, taskId: result.taskId };
      } catch (e) {
        return { ok: false, taskId: "", error: e instanceof Error ? e.message : String(e) };
      }
    }
  }),
  escalateToGm: defineAction({
    description: "Escalates work a Muse subprocess cannot do in the group (artifact builds/deploys, git commits/pushes, anything needing the App-side Muse's own authority or decision) to the App-side Muse: writes a pending escalation row (the wake channel an external watcher relays to him) and a matching stage event (stage=escalated, same detail) on the triggering CEO message. The subprocess then replies in the group AS Muse himself \u2014 honestly stating what it finished, that it has left word for the App-side Muse to execute promptly, that it has no permission for that step in the group, and that the CEO can get it done immediately by sending the request in the Muse App chat \u2014 and stops: it never waits in place and never fakes completion.",
    request: object({
      taskId: number2().int().positive().optional(),
      messageId: number2().int().min(0),
      assistantNo: number2().int().positive().max(1e5),
      detail: string2().trim().min(1).max(2000)
    }),
    response: object({ id: number2() }),
    handler: async (ctx, args) => {
      const db = ctx.db();
      if (args.taskId != null) {
        const task = (await db.select().from(tasks).where(eq(tasks.id, args.taskId)).limit(1))[0];
        if (!task)
          throw new Error("\u4EFB\u52A1\u4E0D\u5B58\u5728");
      }
      let detail = args.detail;
      try {
        const trigger = (await db.select().from(messages).where(eq(messages.id, args.messageId)).limit(1))[0];
        const q = await quoteContextLine(db, trigger?.replyToId);
        if (q && !detail.includes(q))
          detail = `${detail}
\u3010\u672C\u6761\u5F15\u7528\u3011${q}`;
      } catch {}
      const inserted = await db.insert(escalations).values({
        taskId: args.taskId ?? null,
        messageId: args.messageId,
        assistantNo: args.assistantNo,
        detail,
        status: "pending"
      }).returning({ id: escalations.id });
      const id = inserted[0]?.id;
      if (!id)
        throw new Error("escalateToGm: insert returned no rows");
      await insertStageEvent(db, args.messageId, "escalated", args.detail.slice(0, 200), args.assistantNo);
      return { id };
    }
  }),
  resolveEscalation: defineAction({
    description: "Closes an escalation after the GM himself has done the work: marks the row done and stamps resolved_at. getState only surfaces pending rows, so a resolved escalation disappears from the GM's checklist.",
    request: object({ id: number2().int().positive() }),
    response: okResponse,
    handler: async (ctx, args) => {
      const db = ctx.db();
      const updated = await db.update(escalations).set({ status: "done", resolvedAt: new Date }).where(eq(escalations.id, args.id)).returning({ id: escalations.id });
      if (!updated[0])
        throw new Error("\u5347\u7EA7\u8BB0\u5F55\u4E0D\u5B58\u5728");
      return { ok: true };
    }
  }),
  checkForUpdate: defineAction({
    description: "Server-side update check for the settings sheet's \u5F53\u524D\u7248\u672C card (task 179; it used to live in the sidebar header): fetches server/src/version.ts from the GitHub repo (Lnta-Li/musekong-zhi-tai main, timestamp param defeats the raw CDN cache), extracts the remote APP_VERSION and compares it with the running one. Runs server-side because the space iframe's CSP blocks the client from fetching raw.githubusercontent.com directly (CEO, 2026-12-11: capsule never turned into the blue \u66F4\u65B0 button). Any failure (offline, rate limit, garbled file) returns hasUpdate=false with remoteVersion=null so the client keeps the grey version capsule and only notes the check did not succeed.",
    request: object({}),
    response: object({
      currentVersion: string2(),
      remoteVersion: string2().nullable(),
      hasUpdate: boolean2()
    }),
    handler: async () => {
      try {
        const url = `https://raw.githubusercontent.com/${APP_REPO}/main/${APP_VERSION_FILE}` + `?t=${Date.now()}`;
        const res = await fetch(url, {
          cache: "no-store",
          signal: AbortSignal.timeout(1e4)
        });
        if (!res.ok)
          return { currentVersion: APP_VERSION, remoteVersion: null, hasUpdate: false };
        const remoteVersion = extractAppVersion(await res.text());
        return {
          currentVersion: APP_VERSION,
          remoteVersion,
          hasUpdate: !!remoteVersion && compareAppVersions(remoteVersion, APP_VERSION) > 0
        };
      } catch {
        return { currentVersion: APP_VERSION, remoteVersion: null, hasUpdate: false };
      }
    }
  }),
  requestUpdate: defineAction({
    description: "CEO clicked the blue \u66F4\u65B0 button on the settings sheet's \u5F53\u524D\u7248\u672C card after checkForUpdate found a newer version in the GitHub repo (Lnta-Li/musekong-zhi-tai main). Update flow (CEO, 2026-12-11): besides the pending escalation (the wake channel escalateToGm uses, kept as the guaranteed wake), the server posts a VISIBLE update-instruction message into the group under Muse's identity and spawns a Muse subprocess (same buildContextPackage + spawnTask mechanism as sendMessage) whose job is to confirm the request in the group as Muse and notify the App-side Muse via escalateToGm to git pull, build/publish, report in the group and resolve the escalation \u2014 the subprocess itself never runs git or builds (capability wall). The app itself never pulls or builds. Idempotent per remote version: a second click while an update escalation for that version is still pending posts nothing and spawns nothing. Refuses when the claimed remote version is not actually newer than the running APP_VERSION.",
    request: object({ remoteVersion: string2().trim().min(1).max(40) }),
    response: object({ ok: literal(true), alreadyPending: boolean2() }),
    handler: async (ctx, args) => {
      if (!parseAppVersion(args.remoteVersion))
        throw new Error("\u7248\u672C\u53F7\u683C\u5F0F\u4E0D\u6B63\u786E");
      if (compareAppVersions(args.remoteVersion, APP_VERSION) <= 0) {
        throw new Error("\u8FDC\u7AEF\u7248\u672C\u4E0D\u6BD4\u5F53\u524D\u7248\u672C\u65B0\uFF0C\u65E0\u9700\u66F4\u65B0");
      }
      const db = ctx.db();
      const marker = `\u3010\u5E94\u7528\u66F4\u65B0\u3011${APP_VERSION} \u2192 ${args.remoteVersion}`;
      const pending = await db.select({ id: escalations.id, detail: escalations.detail }).from(escalations).where(eq(escalations.status, "pending"));
      if (pending.some((e) => e.detail.includes(marker))) {
        return { ok: true, alreadyPending: true };
      }
      const memberRows = await db.select().from(members);
      const gm = memberRows.find((m) => m.role === "gm");
      const gmId = gm?.id ?? 2;
      const ceoTitle = ceoTitleOf(memberRows);
      const instructionBody = `${ceoTitle}\uFF0C\u6536\u5230\u66F4\u65B0\u6307\u4EE4\uFF1A\u5E94\u7528 v${APP_VERSION} \u2192 v${args.remoteVersion}\u3002` + `\u5DF2\u901A\u77E5\u5E94\u7528\u5916 Muse \u62C9\u53D6 GitHub \u4ED3\u5E93\uFF08${APP_REPO}\uFF09\u6700\u65B0\u4EE3\u7801\u5E76\u6784\u5EFA\u53D1\u5E03\uFF0C\u66F4\u65B0\u5B8C\u6210\u540E\u5728\u7FA4\u91CC\u6C47\u62A5\u3002`;
      const inserted = await db.insert(messages).values({
        senderId: gmId,
        kind: "chat",
        body: instructionBody,
        mentions: JSON.stringify({ all: false, ids: [gmId] })
      }).returning({ id: messages.id, createdAt: messages.createdAt });
      const messageId = inserted[0]?.id ?? 0;
      const messageCreatedAt = inserted[0]?.createdAt ?? new Date;
      const detail = [
        `${marker}`,
        `CEO \u5728\u8BBE\u7F6E\u754C\u9762\u7684\u300C\u5F53\u524D\u7248\u672C\u300D\u5361\u7247\u70B9\u51FB\u4E86\u300C\u66F4\u65B0\u300D\u6309\u94AE\uFF1AGitHub \u4ED3\u5E93 ${APP_REPO}\uFF08main \u5206\u652F\uFF09\u5DF2\u6709\u65B0\u7248\u672C ${args.remoteVersion}\uFF0C\u5F53\u524D\u8FD0\u884C\u7248\u672C ${APP_VERSION}\u3002\u7FA4\u91CC\u5DF2\u53D1\u51FA\u66F4\u65B0\u6307\u4EE4\u6D88\u606F\uFF08id=${messageId}\uFF09\uFF0C\u5E76\u5DF2\u6D3E\u5904\u7406\u8FDB\u7A0B\u5728\u7FA4\u91CC\u4EE5 Muse \u8EAB\u4EFD\u786E\u8BA4\u3001\u901A\u77E5\u5E94\u7528\u5916 Muse\u3002`,
        `\u8BF7\u5E94\u7528\u5916 Muse \u672C\u4EBA\u6267\u884C\u66F4\u65B0\uFF1A1) \u5728\u5E94\u7528\u6E90\u7801\u76EE\u5F55 git pull \u62C9\u53D6\u4ED3\u5E93\u6700\u65B0\u4EE3\u7801\uFF08\u6CE8\u610F\u4FDD\u7559\u672C\u5730\u672A\u63D0\u4EA4\u6539\u52A8\uFF0C\u51B2\u7A81\u65F6\u5148\u6C47\u62A5 CEO \u518D\u5904\u7406\uFF09\uFF1B2) \u6784\u5EFA\u53D1\u5E03\u65B0\u7248\u672C\uFF1B3) \u5728\u7FA4\u91CC\u4EE5 Muse \u8EAB\u4EFD\u6C47\u62A5\u5DF2\u66F4\u65B0\u5230 ${args.remoteVersion} \u5E76\u8BF7 CEO \u9A8C\u6536\uFF1B4) resolveEscalation \u5173\u6389\u672C\u6761\u5347\u7EA7\u8BB0\u5F55\u3002`
      ].join(`
`);
      await db.insert(escalations).values({
        taskId: null,
        messageId,
        assistantNo: 0,
        detail,
        status: "pending"
      });
      try {
        const assistantNo = await nextAssistantNo(db).catch(() => peekAssistantNo(db));
        try {
          await db.insert(typingSignals).values({ memberId: gmId, messageId, triggerAt: messageCreatedAt, assistantNo }).onConflictDoNothing();
        } catch {}
        const extraInstruction = [
          "\u3010\u5E94\u7528\u66F4\u65B0\u6307\u4EE4\u2014\u2014\u672C\u6B21\u6D3E\u751F\u7684\u552F\u4E00\u4EFB\u52A1\uFF0C\u8986\u76D6\u4E0A\u9762\u7684\u901A\u7528\u5206\u8BCA\u6D41\u7A0B\u3011",
          `\u8FD9\u6761\u6D88\u606F\u4E0D\u662F ${ceoTitle} \u7684\u804A\u5929\uFF0C\u800C\u662F\u7CFB\u7EDF\u5728 ${ceoTitle} \u70B9\u51FB\u8BBE\u7F6E\u754C\u9762\u84DD\u8272\u300C\u66F4\u65B0\u300D\u6309\u94AE\u540E\u81EA\u52A8\u53D1\u51FA\u7684\u66F4\u65B0\u6307\u4EE4\uFF1AGitHub \u4ED3\u5E93 ${APP_REPO}\uFF08main \u5206\u652F\uFF09\u5DF2\u6709\u65B0\u7248\u672C v${args.remoteVersion}\uFF0C\u5F53\u524D\u8FD0\u884C\u7248\u672C v${APP_VERSION}\u3002\u4E0D\u8981\u6309\u672A\u6307\u540D\u804A\u5929\u5904\u7406\uFF0C\u4E0D\u8981\u4E2D\u8F6C\u7ED9\u4EFB\u4F55\u6210\u5458\uFF0C\u4E0D\u8981\u5EFA\u4EFB\u52A1\u3002`,
          "\u4F60\u7684\u4EFB\u52A1\u53EA\u6709\u4E09\u6B65\uFF1A",
          `1) \u5148 reportStage(stage="triaged", detail="\u5E94\u7528\u66F4\u65B0\u6307\u4EE4\uFF1Av${APP_VERSION} \u2192 v${args.remoteVersion}\uFF0C\u786E\u8BA4\u5E76\u901A\u77E5\u5E94\u7528\u5916 Muse")\u3002`,
          `2) \u5728\u7FA4\u91CC\u4EE5 Muse \u8EAB\u4EFD\uFF08memberpost\uFF0CmemberId=${gmId}\uFF0CassistantNo=\u4F60\u7684\u7F16\u53F7\uFF0Ckind="chat"\uFF09\u53D1\u4E00\u6761\u7B80\u77ED\u786E\u8BA4\uFF0C\u5982\u300C${ceoTitle}\uFF0C\u66F4\u65B0\u6307\u4EE4\u6536\u5230\uFF0C\u6211\u8FD9\u5C31\u901A\u77E5\u5E94\u7528\u5916 Muse \u62C9\u53D6 v${args.remoteVersion} \u5E76\u6784\u5EFA\u53D1\u5E03\uFF0C\u5B8C\u6210\u540E\u4F1A\u5728\u7FA4\u91CC\u6C47\u62A5\u3002\u300D\u4E0D\u8981\u63D0\u5E55\u540E\u673A\u5236\uFF0C\u4E0D\u8981\u627F\u8BFA\u5B8C\u6210\u65F6\u95F4\u3002`,
          `3) \u901A\u77E5\u5E94\u7528\u5916 Muse\uFF1A\u5148\u7528 getState \u770B pending \u5347\u7EA7\u8BB0\u5F55\u91CC\u662F\u5426\u5DF2\u6709\u542B\u300C${marker}\u300D\u7684\u4E00\u6761\u2014\u2014\u670D\u52A1\u7AEF\u70B9\u51FB\u65F6\u901A\u5E38\u5DF2\u5199\u597D\u8FD9\u6761\u5524\u9192\u8BB0\u5F55\uFF0C\u6709\u5C31\u4E0D\u8981\u91CD\u590D\u8C03\u7528 escalateToGm\uFF1B\u6CA1\u6709\u624D\u8C03\u7528 escalateToGm\uFF08messageId=${messageId}\u3001assistantNo=\u4F60\u7684\u7F16\u53F7\u3001detail \u5199\u660E ${ceoTitle} \u70B9\u51FB\u66F4\u65B0\u6309\u94AE\u3001v${APP_VERSION} \u2192 v${args.remoteVersion}\uFF0C\u8BF7\u5E94\u7528\u5916 Muse git pull \u62C9\u53D6\u4ED3\u5E93\uFF08\u4FDD\u7559\u672C\u5730\u672A\u63D0\u4EA4\u6539\u52A8\uFF0C\u51B2\u7A81\u5148\u6C47\u62A5\uFF09\u3001\u6784\u5EFA\u53D1\u5E03\u3001\u7FA4\u91CC\u6C47\u62A5\u5E76 resolveEscalation \u5173\u5355\uFF09\u3002\u7136\u540E reportStage(stage="escalated", detail="\u5DF2\u901A\u77E5\u5E94\u7528\u5916 Muse \u6267\u884C\u5E94\u7528\u66F4\u65B0")\uFF0C\u518D reportStage(stage="done", detail="\u66F4\u65B0\u6307\u4EE4\u5DF2\u786E\u8BA4\u5E76\u901A\u77E5\u5E94\u7528\u5916 Muse") \u540E\u7ED3\u675F\uFF0C\u4E0D\u8981\u539F\u5730\u7B49\u5F85\u6267\u884C\u3002`,
          "\u6743\u9650\u5899\uFF1Agit \u62C9\u53D6\u4E0E\u6784\u5EFA\u53D1\u5E03\u53EA\u6709\u5E94\u7528\u5916 Muse \u80FD\u505A\uFF0C\u4F60\u7EDD\u4E0D\u81EA\u5DF1\u6267\u884C git \u64CD\u4F5C\u3001\u4E0D\u8981\u6539\u4EE3\u7801\u3001\u4E0D\u8981\u5047\u88C5\u66F4\u65B0\u5DF2\u5B8C\u6210\u3002"
        ].join(`
`);
        const pkg = await buildContextPackage(db, {
          id: messageId,
          body: instructionBody,
          mentions: { all: false, ids: [gmId] },
          createdAt: messageCreatedAt,
          mediaNote: "",
          replyToId: null
        }, assistantNo, extraInstruction);
        try {
          await db.insert(promptArchives).values({
            kind: "assistant_input",
            assistantNo,
            memberId: gmId,
            triggerMessageId: messageId,
            content: pkg
          });
        } catch {}
        const result = await ctx.agent.spawnTask(pkg, {
          expectsAction: "reportStage",
          dedupeKey: `update-${args.remoteVersion}-msg-${messageId}`
        });
        if (!result.ok) {
          await insertStageEvent(db, messageId, "spawn_failed", result.error).catch(() => {});
        }
      } catch (e) {
        await insertStageEvent(db, messageId, "spawn_failed", e instanceof Error ? e.message : String(e)).catch(() => {});
      }
      return { ok: true, alreadyPending: false };
    }
  }),
  setAssistantAvatar: defineAction({
    description: "Stores a new shared avatar image for all GM assistants (every numbered assistant uses this one image; only the number differs) and makes it effective immediately. Set from the console settings sheet by the CEO, or by the GM. The file must already be processed to the member-image spec (160x160 WebP): the settings UI does this in-browser, the team runs ops/set-member-image.py avatar <image> first.",
    request: object({ file: fileArg }),
    response: okResponse,
    handler: async (ctx, args) => {
      const db = ctx.db();
      const blobKey = await storeMemberImage(ctx, "avatar", "assistant", args.file);
      await setSetting(db, "assistant_avatar_blob_key", blobKey);
      return { ok: true };
    }
  }),
  seedAssistantAvatar: defineAction({
    description: "One-time initializer for the shared assistant avatar: when no assistant avatar has been set yet, stores the built-in default (a plush creature with a headset holding a clipboard, generated for this console) as an owned blob and points the assistant_avatar_blob_key setting at it. Never overwrites an avatar the CEO has uploaded \u2014 calling it again is a no-op.",
    request: object({}),
    response: okResponse,
    handler: async (ctx) => {
      const db = ctx.db();
      const { assistantAvatarBlobKey } = await loadSettings(db);
      if (assistantAvatarBlobKey)
        return { ok: true };
      const blobKey = "avatars/assistant-default.webp";
      await ctx.blobs.put(blobKey, Buffer.from(ASSISTANT_AVATAR_BASE64, "base64"), {
        contentType: ASSISTANT_AVATAR_MIME
      });
      await setSetting(db, "assistant_avatar_blob_key", blobKey);
      return { ok: true };
    }
  }),
  getMediaUrl: defineAction({
    description: "Returns a fresh playable/downloadable URL for a message's media attachment.",
    request: object({ messageId: number2().int().positive() }),
    response: object({ url: string2() }),
    handler: async (ctx, args) => {
      const db = ctx.db();
      const row = (await db.select().from(messages).where(eq(messages.id, args.messageId)).limit(1))[0];
      if (!row?.mediaBlobKey)
        throw new Error("\u8FD9\u6761\u6D88\u606F\u6CA1\u6709\u9644\u4EF6");
      return { url: await ctx.blobs.getUrl(row.mediaBlobKey) };
    }
  }),
  sendMessage: defineAction({
    description: "Posts a CEO message to the group chat (image attachments may carry a compressed WebP thumbnail the chat bubbles render instead of the original, task 162; optionally with multiple file/image attachments and/or quoting an earlier message). One message holds exactly one kind of content: each attachment is stored as its own media message FIRST, then the text (when present) is stored as its own message \u2014 so a send's attachments render above its text; text and media are never merged into one row. The text message records its @-mentions as data (mentions: {all, ids} \u2014 the composer's picker selections merged server-side with an '@\u6240\u6709\u4EBA'/'@\u540D\u79F0' scan of the body). After the rows are stored, it atomically draws the next internal handler number from the settings counter (assistant_seq) for the Muse subprocess it is about to spawn \u2014 synchronously posts a typing signal ONLY when exactly one member is mentioned (that member, with the handler number when he is Muse himself \u2014 he was mentioned and is about to reply as himself; @\u6240\u6709\u4EBA/nobody/multiple mentions post NO signal: dispatch handling is a hidden background service whose progress shows only on the stage bar, never as Muse typing in the stream, CEO 2026-12-15) and spawns the handler in a single hop with the assembled context package (keyed to the text row when there is one, else the first attachment row); the assembled package is archived verbatim first (an assistant_input row in prompt_archives, readable later via getMessagePrompt); a spawn failure is recorded as a spawn_failed stage event and never fails this action \u2014 the message is already stored. The app itself never replies, assigns, or speaks for anyone. Rework (task 100): replyToTaskId (the sidebar/details \u8FD4\u5DE5 button; tasks live in the sidebar only, so no quote link is stored) or quoting a task-linked message via replyToId marks the send as a rework continuation of that task: the task is flipped back to \u8FDB\u884C\u4E2D at send time (from \u5F85\u9A8C\u6536/\u5DF2\u5B8C\u6210/\u5DF2\u963B\u585E\uFF1B countdown cleared), and the context package gains a \u8FD4\u5DE5\u7EED\u529E section carrying the task's full handling record (task detail, dispatch context, linked messages, stage events, prompt-archive excerpts) with instructions to continue under the task's ORIGINAL handler number and never create a new task. @Muse (CEO, 2026-12-14, replacing task 103): a mention of Muse himself (@Muse, @\u6240\u6709\u4EBA included) changes nothing about dispatch \u2014 the handler ALWAYS spawns, including when Muse is the only member mentioned, and the spawned subprocess handles and answers the @ IN the group AS Muse himself (typing and posts under Muse's member id, the handler number internal only), with the full context package (recent group messages, discipline, Muse's employee card, shared memory/project file pointers) standing in for resident memory. The server writes NO escalation and NO escalated stage event for an ordinary @Muse; the stage bar shows the handler's progress stages. Escalation to the App-side Muse happens only when the handler itself hits a permission wall (build/publish, git, a deletion it has no permission for) and calls escalateToGm, replying in the group with the prescribed wording. Batched sends (2026-12-14): the host caps one action request at ~12 MiB, so a send whose attachments exceed one request travels as several sequential calls sharing batch.key \u2014 every row stores it in messages.batch_key. A non-final call (batch.final=false) ONLY stores its attachment rows (no typing, no spawn, no escalation, no rework flip) and returns just those rows' ids; the final call stores its own rows, then dispatches exactly once for the whole batch: its response messageIds covers every batch row in creation order (attachments in send order, the text row last), the dispatch anchor/media note span all batch rows, and the quote \u2014 passed on the first call \u2014 stays on the batch's first row (a later call's replyToId/replyToTaskId still resolves rework/context but never re-attaches the quote).",
    privileged: [privileged.makeImageThumbnail],
    request: object({
      body: string2().trim().max(2000),
      replyToId: number2().int().positive().optional(),
      replyToTaskId: number2().int().positive().optional(),
      attachments: array(fileArg).max(30).optional(),
      mentions: mentionsArg.optional(),
      batch: object({
        key: string2().trim().min(1).max(64),
        final: boolean2()
      }).optional()
    }),
    response: sendMessageResponse,
    handler: async (ctx, args) => {
      const db = ctx.db();
      const files = args.attachments ?? [];
      const batchKey = args.batch?.key ?? null;
      const batchRowsBefore = batchKey ? await db.select({ id: messages.id }).from(messages).where(eq(messages.batchKey, batchKey)).orderBy(asc(messages.id)) : [];
      if (!args.body && files.length === 0 && batchRowsBefore.length === 0)
        throw new Error("\u6D88\u606F\u5185\u5BB9\u4E0D\u80FD\u4E3A\u7A7A");
      if (args.batch && !args.batch.final && files.length === 0)
        throw new Error("\u5206\u6279\u53D1\u9001\u7684\u4E2D\u95F4\u6279\u5FC5\u987B\u5E26\u9644\u4EF6");
      const attachBase64Total = files.reduce((n, f) => n + f.dataBase64.length + (f.thumbnail?.dataBase64.length ?? 0), 0);
      if (attachBase64Total > 11200000) {
        throw new Error("\u9644\u4EF6\u592A\u5927\u4E86\uFF1A\u5355\u6B21\u4E0A\u4F20\u7684\u6240\u6709\u9644\u4EF6\u5408\u8BA1\u8D85\u8FC7\u4E0A\u9650\uFF0C\u8BF7\u51CF\u5C11\u5355\u6279\u9644\u4EF6\u540E\u91CD\u8BD5\uFF1B\u6587\u5B57\u53EF\u4EE5\u5148\u5355\u72EC\u53D1\u9001\u3002");
      }
      const ceo = (await db.select().from(members).where(eq(members.role, "ceo")).limit(1))[0];
      if (!ceo)
        throw new Error("\u7FA4\u6210\u5458\u6570\u636E\u4E0D\u5B8C\u6574\uFF1A\u7F3A\u5C11 CEO");
      let replyToId = args.replyToId ?? null;
      let reworkTaskId = null;
      if (args.replyToTaskId != null) {
        reworkTaskId = args.replyToTaskId;
      } else if (replyToId != null) {
        const quoted = (await db.select().from(messages).where(eq(messages.id, replyToId)).limit(1))[0];
        if (quoted?.taskId != null)
          reworkTaskId = quoted.taskId;
      }
      const rowReplyToId = batchRowsBefore.length > 0 ? null : replyToId;
      const messageIds = [];
      let firstRow = true;
      let firstMentions = { all: false, ids: [] };
      let anchorId = null;
      for (const file of files) {
        const media = await storeFile(ctx, file);
        const inserted = await db.insert(messages).values({
          senderId: ceo.id,
          kind: "chat",
          body: "",
          replyToId: firstRow ? rowReplyToId : null,
          batchKey,
          mediaKind: media.kind,
          mediaBlobKey: media.blobKey,
          mediaThumbBlobKey: media.thumbBlobKey,
          mediaName: file.filename,
          mediaMime: file.mimeType
        }).returning({ id: messages.id });
        const rowId = inserted[0]?.id;
        if (rowId != null)
          messageIds.push(rowId);
        firstRow = false;
      }
      if (args.body) {
        const mentions = await resolveMentions(db, args.body, args.mentions);
        firstMentions = mentions;
        const inserted = await db.insert(messages).values({
          senderId: ceo.id,
          kind: "chat",
          body: args.body,
          mentions: JSON.stringify(mentions),
          replyToId: firstRow ? rowReplyToId : null,
          batchKey
        }).returning({ id: messages.id });
        const rowId = inserted[0]?.id;
        if (rowId != null) {
          messageIds.push(rowId);
          anchorId = rowId;
        }
        firstRow = false;
      }
      if (args.batch && !args.batch.final) {
        return { ok: true, messageIds };
      }
      if (batchKey) {
        const ownTextId = args.body ? messageIds[messageIds.length - 1] ?? null : null;
        const ownMediaIds = args.body ? messageIds.slice(0, -1) : messageIds;
        const widened = [
          ...batchRowsBefore.map((r) => r.id),
          ...ownMediaIds,
          ...ownTextId != null ? [ownTextId] : []
        ];
        messageIds.length = 0;
        messageIds.push(...widened);
        if (anchorId == null)
          anchorId = messageIds[0] ?? null;
      }
      if (anchorId == null)
        anchorId = messageIds[0] ?? null;
      const firstId = messageIds[0];
      const dispatchId = anchorId ?? firstId;
      if (firstId != null && dispatchId != null) {
        let firstCreatedAt = new Date;
        let mediaNote = "";
        try {
          const rows = await db.select().from(messages).where(inArray(messages.id, messageIds));
          const first = rows.find((r) => r.id === firstId);
          if (first)
            firstCreatedAt = first.createdAt;
          mediaNote = rows.filter((r) => r.mediaKind).map((r) => `${r.mediaKind} ${r.mediaName || ""}`.trim()).join("\uFF1B");
        } catch {}
        let assistantNo = null;
        try {
          assistantNo = await nextAssistantNo(db);
        } catch {
          try {
            assistantNo = await peekAssistantNo(db);
          } catch {
            assistantNo = null;
          }
        }
        let gmId = 2;
        try {
          const gm = (await db.select().from(members).where(eq(members.role, "gm")).limit(1))[0];
          if (gm)
            gmId = gm.id;
        } catch {}
        try {
          const targetId = !firstMentions.all && firstMentions.ids.length === 1 ? firstMentions.ids[0] ?? null : null;
          if (targetId != null) {
            const signalAssistantNo = targetId === gmId ? assistantNo : null;
            await db.insert(typingSignals).values({ memberId: targetId, messageId: dispatchId, triggerAt: firstCreatedAt, assistantNo: signalAssistantNo }).onConflictDoNothing();
          }
          if (!firstMentions.all && firstMentions.ids.length > 0) {
            const mentioned = await db.select().from(members).where(inArray(members.id, firstMentions.ids));
            for (const m of mentioned) {
              if (isHostedMember(m) && m.id !== targetId) {
                await db.insert(typingSignals).values({ memberId: m.id, messageId: dispatchId, triggerAt: firstCreatedAt, assistantNo: null }).onConflictDoNothing();
              }
            }
          }
        } catch {}
        let reworkSection;
        if (reworkTaskId != null) {
          try {
            reworkSection = await buildReworkSection(db, reworkTaskId) ?? undefined;
            const t = (await db.select().from(tasks).where(eq(tasks.id, reworkTaskId)).limit(1))[0];
            if (t && ["reviewing", "done", "blocked", "review"].includes(t.status)) {
              const now = new Date;
              await db.update(tasks).set({
                status: "working",
                boardOrder: await topBoardOrder(db, "working", t.id),
                reviewingSince: null,
                updatedAt: now
              }).where(eq(tasks.id, t.id));
              if (t.assigneeId != null)
                await syncMemberStatus(db, t.assigneeId);
            }
          } catch {}
        }
        try {
          const extraSection = reworkSection;
          const info = {
            id: dispatchId,
            body: args.body,
            mentions: firstMentions,
            createdAt: firstCreatedAt,
            mediaNote,
            replyToId
          };
          let fanOutIds = [];
          if (reworkTaskId == null && !firstMentions.all && firstMentions.ids.length >= 2) {
            try {
              const mentionedRows = await db.select().from(members).where(inArray(members.id, firstMentions.ids));
              const byId = new Map(mentionedRows.map((m) => [m.id, m]));
              fanOutIds = firstMentions.ids.filter((id) => {
                const m = byId.get(id);
                return m != null && m.role !== "ceo";
              });
            } catch {
              fanOutIds = [];
            }
          }
          if (fanOutIds.length >= 2) {
            for (const memberId of fanOutIds) {
              try {
                const no = await nextAssistantNo(db).catch(async () => await peekAssistantNo(db));
                const pkg = await buildContextPackage(db, info, no, extraSection, memberId);
                try {
                  await db.insert(promptArchives).values({
                    kind: "assistant_input",
                    assistantNo: no,
                    memberId,
                    triggerMessageId: dispatchId,
                    content: pkg
                  });
                } catch {}
                const result = await ctx.agent.spawnTask(pkg, {
                  expectsAction: "reportStage",
                  dedupeKey: `msg-${dispatchId}-m${memberId}`
                });
                if (!result.ok) {
                  try {
                    await insertStageEvent(db, dispatchId, "spawn_failed", result.error);
                  } catch {}
                }
              } catch (e) {
                try {
                  await insertStageEvent(db, dispatchId, "spawn_failed", e instanceof Error ? e.message : String(e));
                } catch {}
              }
            }
          } else {
            const pkg = await buildContextPackage(db, info, assistantNo ?? 1, extraSection);
            if (assistantNo != null) {
              try {
                await db.insert(promptArchives).values({
                  kind: "assistant_input",
                  assistantNo,
                  triggerMessageId: dispatchId,
                  content: pkg
                });
              } catch {}
            }
            const result = await ctx.agent.spawnTask(pkg, {
              expectsAction: "reportStage",
              dedupeKey: `msg-${dispatchId}`
            });
            if (!result.ok) {
              try {
                await insertStageEvent(db, dispatchId, "spawn_failed", result.error);
              } catch {}
            }
          }
        } catch (e) {
          try {
            await insertStageEvent(db, dispatchId, "spawn_failed", e instanceof Error ? e.message : String(e));
          } catch {}
        }
      }
      return { ok: true, messageIds };
    }
  }),
  setMemberImage: defineAction({
    description: "The member-image module's unified store action (task 131): associates a processed avatar (160x160 WebP) or profile-card cover (1024x416 WebP) with any member \u2014 CEO, GM, or tool member \u2014 storing the bytes as an owned blob and writing members.avatar_blob_key / cover_blob_key, so team-configured images are database data, never hardcoded app assets. The file must already be processed to spec: run ops/set-member-image.py <avatar|cover> <image> first (it crops to the aspect ratio, resizes to the minimum needed size, and WebP-compresses automatically); raw unprocessed images are rejected with the remedy. A stored avatar takes display precedence over the member's bundled official-logo fallback (avatarKey).",
    request: object({
      memberId: number2().int().positive(),
      kind: _enum(["avatar", "cover"]),
      file: fileArg
    }),
    response: okResponse,
    handler: async (ctx, args) => {
      const db = ctx.db();
      const member = (await db.select().from(members).where(eq(members.id, args.memberId)).limit(1))[0];
      if (!member)
        throw new Error("\u6210\u5458\u4E0D\u5B58\u5728");
      const blobKey = await storeMemberImage(ctx, args.kind, `member-${member.id}`, args.file);
      await db.update(members).set(args.kind === "avatar" ? { avatarBlobKey: blobKey } : { coverBlobKey: blobKey }).where(eq(members.id, member.id));
      return { ok: true };
    }
  }),
  setCeoAvatar: defineAction({
    description: "Stores the CEO's self-uploaded avatar image and makes it his group avatar immediately. Only the CEO member's avatar is changed. The profile-card UI processes the upload to the member-image spec (160x160 WebP) in-browser before calling; equivalent to setMemberImage with kind=avatar for the CEO.",
    request: object({ file: fileArg }),
    response: okResponse,
    handler: async (ctx, args) => {
      const db = ctx.db();
      const ceo = (await db.select().from(members).where(eq(members.role, "ceo")).limit(1))[0];
      if (!ceo)
        throw new Error("\u7FA4\u6210\u5458\u6570\u636E\u4E0D\u5B8C\u6574\uFF1A\u7F3A\u5C11 CEO");
      const blobKey = await storeMemberImage(ctx, "avatar", "ceo", args.file);
      await db.update(members).set({ avatarBlobKey: blobKey }).where(eq(members.id, ceo.id));
      return { ok: true };
    }
  }),
  setCeoCover: defineAction({
    description: "Stores the CEO's self-uploaded profile cover image and shows it at the top of his profile card immediately. Only the CEO member's cover is changed; other members' covers are GM-maintained via setMemberImage / setMemberCover. The profile-card UI processes the upload to the member-image spec (1024x416 WebP) in-browser before calling.",
    request: object({ file: fileArg }),
    response: okResponse,
    handler: async (ctx, args) => {
      const db = ctx.db();
      const ceo = (await db.select().from(members).where(eq(members.role, "ceo")).limit(1))[0];
      if (!ceo)
        throw new Error("\u7FA4\u6210\u5458\u6570\u636E\u4E0D\u5B8C\u6574\uFF1A\u7F3A\u5C11 CEO");
      const blobKey = await storeMemberImage(ctx, "cover", "ceo", args.file);
      await db.update(members).set({ coverBlobKey: blobKey }).where(eq(members.id, ceo.id));
      return { ok: true };
    }
  }),
  setMemberCover: defineAction({
    description: "Stores a member's profile cover (background poster) image; the profile card shows it immediately as a fixed-height banner whose bottom fades into the card. GM-maintained \u2014 typically set from a portrait the member generated of themselves, processed first with ops/set-member-image.py cover <image> (1024x416 WebP; raw images are rejected). Equivalent to setMemberImage with kind=cover. Clear it via updateMember with coverBlobKey: null.",
    request: object({ memberId: number2().int().positive(), file: fileArg }),
    response: okResponse,
    handler: async (ctx, args) => {
      const db = ctx.db();
      const member = (await db.select().from(members).where(eq(members.id, args.memberId)).limit(1))[0];
      if (!member)
        throw new Error("\u6210\u5458\u4E0D\u5B58\u5728");
      const blobKey = await storeMemberImage(ctx, "cover", `member-${member.id}`, args.file);
      await db.update(members).set({ coverBlobKey: blobKey }).where(eq(members.id, member.id));
      return { ok: true };
    }
  }),
  createTask: defineAction({
    description: "Creates a task in the console (used by the GM when dispatching work to a member). The task appears ONLY in the sidebar task list \u2014 no task card is posted into the group stream (CEO, 2026-12-18); the stream carries member replies and blocking facts only. Starts as queued/\u63A5\u6536\u4E2D\uFF1B the assignee's first progress post moves it to working/\u8FDB\u884C\u4E2D and a result post completes it \uFF08\u5DF2\u5B8C\u6210\uFF09; status and progress updates show in the sidebar and the task details window. \u4EE3\u56DE\u8FB9\u754C (CEO, 2026-12-18): the optional announcement is posted as its own message under the assignee's identity (senderId = assignee, no assistant number) ONLY when the assignee is Muse himself or a proxy-reply member without language processing (Bilibili hosted account / MiniMax / \u98DE\u4E66\uFF09 \u2014 write only work-related facts for them. When the assignee is a language member (Gemini / ChatGPT / DeepSeek / \u8C46\u5305 / Codex CLI, unknown kinds default to language), the server DROPS the announcement entirely: his acknowledgement can only come from his platform's real reply, relayed verbatim, so do not write one \u2014 light his typing instead. An unassigned task's announcement falls back to the GM. The assistant never posts task wording/confirmation text under its own identity, and never authors a language member's acknowledgement.",
    request: object({
      title: string2().trim().min(1).max(120),
      detail: string2().trim().max(2000),
      assigneeId: number2().int().positive().optional(),
      announcement: string2().trim().max(2000).optional(),
      dispatchContext: dispatchContextSchema.optional(),
      assistantNo: assistantNoArg
    }),
    response: object({ id: number2() }),
    handler: async (ctx, args) => {
      const db = ctx.db();
      let assignee;
      if (args.assigneeId != null) {
        assignee = (await db.select().from(members).where(eq(members.id, args.assigneeId)).limit(1))[0];
        if (!assignee)
          throw new Error("\u88AB\u5206\u6D3E\u7684\u6210\u5458\u4E0D\u5B58\u5728");
        if (assignee.removedAt)
          throw new Error("\u8BE5\u6210\u5458\u5DF2\u79FB\u51FA\u7FA4\u804A\uFF0C\u65E0\u6CD5\u518D\u5206\u6D3E\u4EFB\u52A1");
      }
      if (args.assistantNo != null) {
        const gmRow = (await db.select().from(members).where(eq(members.role, "gm")).limit(1))[0];
        await assertAssistantScope(db, args.assistantNo, args.assigneeId ?? gmRow?.id ?? -1, "\u5EFA\u4EFB\u52A1");
      }
      const inserted = await db.insert(tasks).values({
        boardOrder: await topBoardOrder(db, "queued"),
        title: args.title,
        detail: args.detail,
        dispatchContext: args.dispatchContext,
        assigneeId: args.assigneeId ?? null,
        assistantNo: args.assistantNo ?? null,
        status: "queued",
        progress: 0
      }).returning({ id: tasks.id });
      const taskId = inserted[0]?.id;
      if (!taskId)
        throw new Error("createTask: insert returned no rows");
      const gm = (await db.select().from(members).where(eq(members.role, "gm")).limit(1))[0];
      const announcementAllowed = !assignee || assignee.role === "gm" || isProxyReplyMember(assignee);
      if (gm && args.announcement && announcementAllowed) {
        await db.insert(messages).values({
          senderId: assignee ? assignee.id : gm.id,
          kind: "chat",
          body: args.announcement,
          assistantNo: assignee ? null : args.assistantNo ?? null,
          taskId
        });
      }
      if (args.assigneeId != null)
        await syncMemberStatus(db, args.assigneeId);
      return { id: taskId };
    }
  }),
  getRelayPackage: defineAction({
    description: "Returns the latest group text verbatim, the target member's public employee card, and the configured command set. Fill gmMessage and pass the result as dispatchContext to createTask or setTaskDispatchContext (the four text sections; lastMessageId/newMessageCount/infiniteChat are loop bookkeeping, not part of the stored pack). Without sinceMessageId the context is the newest relayContextCount text messages, as before. With sinceMessageId (\u65E0\u9650\u7EED\u804A task 183) the context carries ONLY text messages with id greater than it \u2014 the new messages since the caller's last fetch \u2014 headed by a line saying exactly that, so a continuation round never re-relays the recent window. Either way lastMessageId is the cursor this fetch covered up to (pass it back as sinceMessageId next round; when an incremental fetch is capped, it is the last included message so nothing is skipped), newMessageCount is how many text messages the context carries, and infiniteChat is the live \u65E0\u9650\u7EED\u804A switch state at fetch time.",
    request: object({
      memberId: number2().int().positive(),
      sinceMessageId: number2().int().min(0).optional()
    }),
    response: relayPackageResponse,
    handler: async (ctx, { memberId, sinceMessageId }) => {
      const db = ctx.db();
      const { members: members2, messages: messages2 } = exports_schema;
      const [member] = await db.select({
        name: members2.name,
        department: members2.department,
        title: members2.title,
        capabilities: members2.capabilities,
        profileNote: members2.profileNote,
        credentialStatus: members2.credentialStatus,
        removedAt: members2.removedAt
      }).from(members2).where(eq(members2.id, memberId)).limit(1);
      if (!member)
        throw new Error("\u6210\u5458\u4E0D\u5B58\u5728");
      if (member.removedAt)
        throw new Error("\u8BE5\u6210\u5458\u5DF2\u79FB\u51FA\u7FA4\u804A\uFF0C\u65E0\u6CD5\u518D\u6D3E\u53D1");
      const { commands, relayContextCount, infiniteChat } = await loadSettings(db);
      const ceoRow = (await db.select().from(members2).where(eq(members2.role, "ceo")).limit(1))[0];
      const ceoTitle = ceoRow ? `${ceoRow.name}\u603B` : "CEO";
      const [newestRow] = await db.select({ v: max(messages2.id) }).from(messages2);
      const newestId = newestRow?.v ?? 0;
      const incremental = sinceMessageId != null;
      const INCREMENTAL_LIMIT = 200;
      const fetched = incremental ? await db.select({
        id: messages2.id,
        body: messages2.body,
        createdAt: messages2.createdAt,
        senderId: messages2.senderId,
        senderName: members2.name,
        replyToId: messages2.replyToId
      }).from(messages2).leftJoin(members2, eq(messages2.senderId, members2.id)).where(and(ne(messages2.body, ""), gt(messages2.id, sinceMessageId))).orderBy(asc(messages2.id)).limit(INCREMENTAL_LIMIT) : await db.select({
        id: messages2.id,
        body: messages2.body,
        createdAt: messages2.createdAt,
        senderId: messages2.senderId,
        senderName: members2.name,
        replyToId: messages2.replyToId
      }).from(messages2).leftJoin(members2, eq(messages2.senderId, members2.id)).where(ne(messages2.body, "")).orderBy(desc(messages2.createdAt), desc(messages2.id)).limit(relayContextCount);
      const recent = incremental ? fetched : fetched.slice().reverse();
      const capped = incremental && fetched.length >= INCREMENTAL_LIMIT;
      const lastMessageId = capped ? fetched[fetched.length - 1]?.id ?? sinceMessageId ?? newestId : Math.max(newestId, sinceMessageId ?? 0);
      const quotedIds = [...new Set(recent.map((r) => r.replyToId).filter((v) => v != null))];
      const quotedRows = quotedIds.length ? await db.select().from(messages2).where(inArray(messages2.id, quotedIds)) : [];
      const memberRows = await db.select({ id: members2.id, name: members2.name }).from(members2);
      const nameById = new Map(memberRows.map((m) => [m.id, m.name]));
      const quoteById = new Map;
      for (const q of quotedRows) {
        const qs = q.senderId != null ? nameById.get(q.senderId) ?? `\u6210\u5458 #${q.senderId}` : "\u7CFB\u7EDF";
        const qb = q.body.trim() ? truncateText(q.body.trim(), 500) : q.mediaKind ? `[\u9644\u4EF6 ${q.mediaKind}]` : "\uFF08\u4EFB\u52A1\uFF09";
        quoteById.set(q.id, `\uFF08\u5F15\u7528 ${qs} \u7684\u6D88\u606F\uFF1A\u300C${qb}\u300D\uFF09`);
      }
      const lines = recent.map(({ id, body, createdAt, senderId, senderName, replyToId }) => {
        const sender = senderName ?? (senderId == null ? "\u7CFB\u7EDF" : `\u6210\u5458 #${senderId}`);
        const quote = replyToId != null ? quoteById.get(replyToId) ?? `\uFF08\u5F15\u7528\u6D88\u606F #${replyToId}\uFF09` : "";
        return incremental ? `[${createdAt.toISOString()}] #${id} ${sender}${quote}
${body}` : `[${createdAt.toISOString()}] ${sender}${quote}
${body}`;
      });
      return {
        context: incremental ? [
          `\u3010\u7EED\u804A\u65B0\u589E\u3011\u4EE5\u4E0B\u662F\u4E0A\u4E00\u6B21\u6293\u53D6\u7684\u6700\u540E\u4E00\u6761\u6D88\u606F\uFF08id=${sinceMessageId}\uFF09\u4E4B\u540E\u65B0\u589E\u7684\u4FE1\u606F\uFF0C\u5171 ${lines.length} \u6761\uFF1B\u66F4\u65E9\u7684\u5185\u5BB9\u4E0A\u4E00\u8F6E\u5DF2\u7ECF\u9001\u8FBE\uFF0C\u4E0D\u8981\u91CD\u590D\u56DE\u590D\u65E7\u5185\u5BB9\u3002`,
          lines.length > 0 ? lines.join(`

`) : "\uFF08\u6682\u65E0\u65B0\u589E\u6D88\u606F\uFF09"
        ].join(`

`) : lines.join(`

`),
        employeeCard: [
          `\u540D\u79F0\uFF1A${member.name}`,
          `\u90E8\u95E8\uFF1A${member.department}`,
          `\u804C\u79F0\uFF1A${member.title}`,
          `\u80FD\u529B\u8BF4\u660E\uFF1A${member.capabilities}`,
          `\u63A5\u5165\uFF0F\u4EBA\u683C\u5907\u6CE8\uFF1A${member.profileNote}`,
          `\u51ED\u8BC1\u72B6\u6001\uFF1A${member.credentialStatus === "saved" ? "\u5DF2\u8BB0\u5F55" : "\u672A\u8BB0\u5F55"}`
        ].join(`
`),
        commands: renderCommandsText(commands, ceoTitle),
        gmMessage: "",
        lastMessageId,
        newMessageCount: lines.length,
        infiniteChat
      };
    }
  }),
  setTaskDispatchContext: defineAction({
    description: "Stores or replaces the exact dispatch text for an existing task. Pass the task ID and the four original text sections. Include credential status only. This action does not post a chat message.",
    request: object({
      taskId: number2().int().positive(),
      dispatchContext: dispatchContextSchema
    }),
    response: okResponse,
    handler: async (ctx, args) => {
      const db = ctx.db();
      const [task] = await db.update(tasks).set({ dispatchContext: args.dispatchContext }).where(eq(tasks.id, args.taskId)).returning({ id: tasks.id });
      if (!task)
        throw new Error("\u4EFB\u52A1\u4E0D\u5B58\u5728");
      return { ok: true };
    }
  }),
  memberPost: defineAction({
    description: "Posts a member's command reply into the group verbatim \u2014 the body after the command token is stored and shown exactly as the member wrote it, never summarized or reworded. Relay rules (CEO, 2026-12-11): every command token is stripped on relay \u2014 always pass only the body after the token, never the token itself (a member's \u3010\u56DE\u590D\u3011\u597D\u7684 enters the group as just \u597D\u7684\uFF09; and if a member's reply is \u3010\u4E0D\u56DE\u590D\u3011 or starts with \u3010\u4E0D\u56DE\u590D\u3011, do not call this action at all \u2014 nothing is posted and that member's relay ends silently. Kinds map to commands: chat=\u3010\u53D1\u8A00\u3011, question=\u3010\u63D0\u95EE\u3011 (to CEO/GM), progress=\u3010\u8FDB\u5EA6\u3011 (moves the linked task to \u8FDB\u884C\u4E2D\uFF09, result=\u3010\u6210\u679C\u3011 (marks the linked task done), blocked=\u3010\u963B\u585E\u3011 (moves the linked task to \u5DF2\u963B\u585E\uFF09. The optional taskStatus overrides the kind-derived task transition \u2014 pass taskStatus='reviewing' with a result post when the delivery still needs the CEO's acceptance \uFF08\u5F85\u9A8C\u6536 instead of \u5DF2\u5B8C\u6210\uFF09, or taskStatus='done' when the CEO has confirmed acceptance. Any @-mentions are recorded as data on the message (mentions {all, ids}, resolved from the optional picker input merged with an '@\u6240\u6709\u4EBA'/'@\u540D\u79F0' body scan). \u4EE3\u56DE\u8FB9\u754C (CEO, 2026-12-18): a language member's post (Gemini / ChatGPT / DeepSeek / \u8C46\u5305 / Codex CLI, unknown kinds default to language) may only carry his platform's real reply verbatim, or a factual blocked report (login/verification/platform error/quota \u2014 platform prompt verbatim, what the CEO must do, no opinion or plan promise); never author his subjective reply, chat, acknowledgement, or progress musing \u2014 light his typing and relay instead. Such posts carry NO assistantNo, and the server refuses a numbered post under a language member's id. Proxy-reply members (Bilibili/MiniMax/\u98DE\u4E66\uFF09 are answered for by Muse with work-related facts only (MiniMax chat: the fixed sentence only), also with no assistantNo. Muse's own posts carry his member id plus assistantNo. The app adds no follow-up messages of its own. Every post \u2014 GM or member, chat/progress/result/blocked alike \u2014 appears as its own standalone chat bubble; taskId only links status transitions, reply text is never folded into the task record or any system surface.",
    request: object({
      memberId: number2().int().positive(),
      kind: _enum(["chat", "question", "progress", "result", "blocked"]),
      body: string2().trim().min(1).max(4000),
      taskId: number2().int().positive().optional(),
      taskStatus: taskStatusArg,
      progress: number2().int().min(0).max(100).optional(),
      replyToId: number2().int().positive().optional(),
      mentions: mentionsArg.optional(),
      assistantNo: assistantNoArg
    }),
    response: okResponse,
    handler: async (ctx, args) => {
      const db = ctx.db();
      const member = (await db.select().from(members).where(eq(members.id, args.memberId)).limit(1))[0];
      if (!member)
        throw new Error("\u6210\u5458\u4E0D\u5B58\u5728");
      if (member.removedAt)
        throw new Error("\u8BE5\u6210\u5458\u5DF2\u79FB\u51FA\u7FA4\u804A\uFF0C\u65E0\u6CD5\u518D\u53D1\u5E16");
      if (args.assistantNo != null) {
        await assertAssistantScope(db, args.assistantNo, args.memberId, "\u53D1\u5E16");
      }
      if (args.assistantNo != null && isLanguageMember(member)) {
        throw new Error(`\u5DF2\u62E6\u622A\u4EE3\u56DE\uFF1A${member.name} \u662F\u8BED\u8A00\u7C7B\u6210\u5458\uFF0CMuse \u5B50\u8FDB\u7A0B\u7EDD\u4E0D\u4EE3\u66FF\u4ED6\u56DE\u590D\u4E3B\u89C2\u6027\u5185\u5BB9\u3001\u95F2\u804A\u3001\u786E\u8BA4\u8BDD\u6216\u8FDB\u5EA6\u611F\u60F3\u3002\u6B63\u5E38\u5BF9\u8BDD/\u4EFB\u52A1\u53EA\u70B9\u4EAE\u4ED6\u7684 typing\u3001\u628A CEO \u539F\u8BDD\u4E2D\u8F6C\u5230\u4ED6\u7684\u5E73\u53F0\u3001\u7B49\u771F\u5B9E\u56DE\u590D\u540E\u4E0D\u5E26 assistantNo \u539F\u6587\u53D1\u56DE\u7FA4\uFF1B\u767B\u5F55/\u9A8C\u8BC1/\u5E73\u53F0\u5F02\u5E38/\u989D\u5EA6\u7B49\u963B\u585E\u53EA\u53D1\u4E8B\u5B9E\u53CD\u9988\uFF08\u5E73\u53F0\u63D0\u793A\u539F\u6587\u3001\u9700\u8981 CEO \u505A\u4EC0\u4E48\uFF09\uFF0C\u540C\u6837\u4E0D\u5E26 assistantNo\u3002`);
      }
      const taskId = await resolveTaskId(db, args.memberId, args.kind, args.taskId);
      const mentions = await resolveMentions(db, args.body, args.mentions);
      await db.insert(messages).values({
        senderId: args.memberId,
        kind: args.kind,
        body: args.body,
        assistantNo: member.role === "gm" ? args.assistantNo ?? null : null,
        mentions: JSON.stringify(mentions),
        taskId,
        replyToId: args.replyToId ?? null
      });
      await applyPostEffects(db, {
        memberId: args.memberId,
        kind: args.kind,
        body: args.body,
        taskId,
        progress: args.progress,
        taskStatus: args.taskStatus
      });
      return { ok: true };
    }
  }),
  memberPostMedia: defineAction({
    description: "Posts a member's deliverable file (video, image, audio, or other file) into the group as a playable/viewable media message under that member's name \u2014 e.g. a finished video or a generated image that is the actual work product. The file bytes are stored as an owned blob. An image file may carry a compressed WebP thumbnail (file.thumbnail, task 162: longest side 640px, quality ~0.52) that chat bubbles render instead of the original; when none is carried the server generates one from the original at store time (2026-12-15 guarantee), so an image row lands without a thumbnail only when it is already tiny or generation failed \u2014 opening the chat never backfills or scans (CEO 2026-12-13, performance). The media is its own message; a non-empty body is posted as a separate text message right after it (one message holds one kind of content). Multi-image delivery (CEO, 2026-12-15): when one delivery carries several images, call this once per image with the SAME batchKey on every call and the caption only in the LAST call's body (or one memberPost after all the images) \u2014 the client then renders the images as one horizontal thumbnail strip above the caption text instead of one bubble per image; never alternate image/text/image/text. \u4EE3\u56DE\u8FB9\u754C (CEO, 2026-12-18): a language member's media caption must be his platform's real words verbatim \u2014 never author a subjective caption or acknowledgement for him; a proxy-reply member's (Bilibili/MiniMax/\u98DE\u4E66\uFF09 caption carries work-related facts only.",
    privileged: [privileged.makeImageThumbnail],
    request: object({
      memberId: number2().int().positive(),
      kind: _enum(["chat", "question", "progress", "result", "blocked"]),
      body: string2().trim().max(4000),
      taskId: number2().int().positive().optional(),
      taskStatus: taskStatusArg,
      progress: number2().int().min(0).max(100).optional(),
      replyToId: number2().int().positive().optional(),
      mentions: mentionsArg.optional(),
      assistantNo: assistantNoArg,
      batchKey: string2().trim().min(1).max(80).optional(),
      file: fileArg
    }),
    response: okResponse,
    handler: async (ctx, args) => {
      const db = ctx.db();
      const member = (await db.select().from(members).where(eq(members.id, args.memberId)).limit(1))[0];
      if (!member)
        throw new Error("\u6210\u5458\u4E0D\u5B58\u5728");
      if (member.removedAt)
        throw new Error("\u8BE5\u6210\u5458\u5DF2\u79FB\u51FA\u7FA4\u804A\uFF0C\u65E0\u6CD5\u518D\u4EA4\u4ED8\u5A92\u4F53");
      if (args.assistantNo != null) {
        await assertAssistantScope(db, args.assistantNo, args.memberId, "\u4EA4\u4ED8\u5A92\u4F53");
      }
      const taskId = await resolveTaskId(db, args.memberId, args.kind, args.taskId);
      const media = await storeFile(ctx, args.file);
      const postAssistantNo = member.role === "gm" ? args.assistantNo ?? null : null;
      await db.insert(messages).values({
        senderId: args.memberId,
        kind: args.kind,
        body: "",
        assistantNo: postAssistantNo,
        taskId,
        replyToId: args.replyToId ?? null,
        mediaKind: media.kind,
        mediaBlobKey: media.blobKey,
        mediaThumbBlobKey: media.thumbBlobKey,
        mediaName: args.file.filename,
        mediaMime: args.file.mimeType,
        batchKey: args.batchKey ?? null
      });
      if (args.body) {
        const mentions = await resolveMentions(db, args.body, args.mentions);
        await db.insert(messages).values({
          senderId: args.memberId,
          kind: args.kind,
          body: args.body,
          assistantNo: postAssistantNo,
          mentions: JSON.stringify(mentions),
          taskId,
          batchKey: args.batchKey ?? null
        });
      }
      await applyPostEffects(db, {
        memberId: args.memberId,
        kind: args.kind,
        body: args.body,
        taskId,
        progress: args.progress,
        taskStatus: args.taskStatus
      });
      return { ok: true };
    }
  }),
  backfillMissingThumbnails: defineAction({
    description: "One-time repair (2026-12-15): generates chat-bubble thumbnails for image messages stored before the server-side thumbnail guarantee existed (member deliverables that arrived with no carried thumbnail \u2014 the winter-solstice posters, the seal cutout). Processes a small id-ordered batch per call (default 20, max 50) so it never scans or stalls the app; each original is resolved read-only from the blob store on the host and thumbnailed there (640px WebP), then stored through the normal blob channel and linked onto the message row. Returns how many rows were processed, how many gained a thumbnail, and how many image rows still lack one; a row whose generation fails is left for a later call. Idempotent \u2014 rows that already have a thumbnail are never touched.",
    request: object({
      limit: number2().int().min(1).max(50).optional()
    }),
    response: backfillThumbnailsResponse,
    privileged: [privileged.makeStoredImageThumbnail],
    handler: async (ctx, args) => {
      const db = ctx.db();
      const missing = and(eq(messages.mediaKind, "image"), isNull(messages.mediaThumbBlobKey), isNotNull(messages.mediaBlobKey));
      const rows = await db.select({ id: messages.id, mediaBlobKey: messages.mediaBlobKey }).from(messages).where(missing).orderBy(asc(messages.id)).limit(args.limit ?? 20);
      let generated = 0;
      for (const row of rows) {
        if (!row.mediaBlobKey)
          continue;
        try {
          const result = await ctx.executePrivileged(privileged.makeStoredImageThumbnail, {
            spaceDir: ctx.spaceDir,
            blobKey: row.mediaBlobKey
          });
          if (!result.thumbnailBase64)
            continue;
          const bytes = Buffer.from(result.thumbnailBase64, "base64");
          const head = await ctx.blobs.head(row.mediaBlobKey).catch(() => null);
          if (head && bytes.length >= head.sizeBytes)
            continue;
          const thumbBlobKey = await storeThumbnailBytes(ctx, bytes, "image/webp");
          if (!thumbBlobKey)
            continue;
          await db.update(messages).set({ mediaThumbBlobKey: thumbBlobKey }).where(eq(messages.id, row.id));
          generated++;
        } catch {}
      }
      const remainingRows = await db.select({ n: count() }).from(messages).where(missing);
      return {
        ok: true,
        processed: rows.length,
        generated,
        remaining: remainingRows[0]?.n ?? 0
      };
    }
  }),
  listTaskBoard: defineAction({
    description: "Returns EVERY task in lightweight board form (id, title, status, progress, assignee, assistant number, boardOrder, timestamps) for the task management board (task 106). boardOrder is the card's manual rank inside its status column (task 121 rework: same-column drags persist their order); the client sorts each column by it, falling back to updatedAt-desc for rows without one. getState keeps its 60-row, detail-rich task list for the sidebar \u2014 raising that cap would bloat every poll with detail/dispatchContext payloads \u2014 so the board fetches this full, slim list when it opens and writes drags (status and/or boardOrder) back through updateTaskProgress.",
    request: object({}),
    response: object({
      tasks: array(object({
        id: number2(),
        title: string2(),
        status: _enum(["queued", "working", "review", "reviewing", "blocked", "done", "cancelled"]),
        progress: number2(),
        assigneeId: number2().nullable(),
        assistantNo: number2().nullable(),
        boardOrder: number2().nullable(),
        createdAt: string2(),
        updatedAt: string2()
      }))
    }),
    handler: async (ctx) => {
      const db = ctx.db();
      const rows = await db.select({
        id: tasks.id,
        title: tasks.title,
        status: tasks.status,
        progress: tasks.progress,
        assigneeId: tasks.assigneeId,
        assistantNo: tasks.assistantNo,
        boardOrder: tasks.boardOrder,
        createdAt: tasks.createdAt,
        updatedAt: tasks.updatedAt
      }).from(tasks).orderBy(asc(tasks.boardOrder), desc(tasks.updatedAt), desc(tasks.id));
      return {
        tasks: rows.map((t) => ({
          ...t,
          createdAt: t.createdAt.toISOString(),
          updatedAt: t.updatedAt.toISOString()
        }))
      };
    }
  }),
  updateTaskProgress: defineAction({
    description: "Sets a task's progress percent and/or its status \u2014 sidebar only (task 96; tasks live in the sidebar, CEO 2026-12-18): a pure progress/status update NEVER posts a chat message; percentages live on the sidebar task alone. An optional note still posts verbatim as a progress message, because it carries the member's own substantive words (the same standing as a memberPost \u3010\u8FDB\u5EA6\u3011 report) \u2014 never use a note just to restate a percentage, and never use it to author a language member's acknowledgement or subjective progress musing \uFF08\u4EE3\u56DE\u8FB9\u754C\uFF0C CEO 2026-12-18): a language assignee's note may only be his platform's real words verbatim (prefer memberPost for those), a proxy-reply assignee's note only work-related facts. Without an explicit status, progress >= 100 completes the task and anything lower marks it working. Pass status explicitly for the other transitions: 'reviewing' when the work is delivered and waiting for the CEO's acceptance \uFF08\u5F85\u9A8C\u6536\uFF09, 'done' once the CEO confirms, 'blocked' when it cannot proceed \uFF08\u5DF2\u963B\u585E\uFF09, 'working' when a blocked task resumes. boardOrder (task 121 rework) is the task-board drag position: pass it with the drop column's status to persist a same-column reorder or a cross-column drop at an exact spot; a boardOrder-only call reorders without touching status or progress, and re-setting the status a task already has (a same-column drop) never restarts its \u5F85\u9A8C\u6536 countdown. A status change WITHOUT boardOrder re-ranks the task to the top of its new column.",
    request: object({
      taskId: number2().int().positive(),
      progress: number2().int().min(0).max(100).optional(),
      status: taskStatusArg,
      boardOrder: number2().finite().optional(),
      note: string2().trim().max(2000).optional()
    }),
    response: okResponse,
    handler: async (ctx, args) => {
      const db = ctx.db();
      const task = (await db.select().from(tasks).where(eq(tasks.id, args.taskId)).limit(1))[0];
      if (!task)
        throw new Error("\u4EFB\u52A1\u4E0D\u5B58\u5728");
      if (args.progress == null && args.status == null && args.boardOrder == null) {
        throw new Error("\u8FDB\u5EA6\u3001\u72B6\u6001\u4E0E\u6392\u5E8F\u81F3\u5C11\u8981\u63D0\u4F9B\u4E00\u9879");
      }
      const nextStatus = args.status ?? (args.boardOrder != null ? task.status : args.progress != null && args.progress >= 100 ? "done" : "working");
      const nextProgress = args.progress ?? (nextStatus === "done" ? 100 : task.progress);
      const now = new Date;
      const boardOrder = args.boardOrder ?? (task.status !== nextStatus ? await topBoardOrder(db, nextStatus, task.id) : task.boardOrder);
      await db.update(tasks).set({
        boardOrder,
        progress: nextProgress,
        status: nextStatus,
        reviewingSince: nextStatus === "reviewing" ? task.status === "reviewing" && task.reviewingSince ? task.reviewingSince : now : null,
        updatedAt: now
      }).where(eq(tasks.id, args.taskId));
      if (task.assigneeId != null) {
        if (args.note) {
          await db.insert(messages).values({
            senderId: task.assigneeId,
            kind: "progress",
            body: args.note,
            taskId: args.taskId
          });
        }
        await syncMemberStatus(db, task.assigneeId);
      }
      return { ok: true };
    }
  }),
  approveTask: defineAction({
    description: "CEO acceptance (task 97): the \u901A\u8FC7 button on a \u5F85\u9A8C\u6536 sidebar task. Moves the task straight to \u5DF2\u5B8C\u6210 (done, progress 100) with no GM/assistant involvement and no chat message \u2014 sidebar only, like every status update. Guarded: it refuses any task whose current status is not reviewing, so a stale click can never complete a task that is still \u51C6\u5907\u4E2D/\u8FDB\u884C\u4E2D or already finished.",
    request: object({
      taskId: number2().int().positive()
    }),
    response: okResponse,
    handler: async (ctx, args) => {
      const db = ctx.db();
      const task = (await db.select().from(tasks).where(eq(tasks.id, args.taskId)).limit(1))[0];
      if (!task)
        throw new Error("\u4EFB\u52A1\u4E0D\u5B58\u5728");
      if (task.status !== "reviewing") {
        throw new Error("\u53EA\u6709\u5F85\u9A8C\u6536\u72B6\u6001\u7684\u4EFB\u52A1\u53EF\u4EE5\u901A\u8FC7\u9A8C\u6536");
      }
      const now = new Date;
      await db.update(tasks).set({
        status: "done",
        boardOrder: await topBoardOrder(db, "done", task.id),
        progress: 100,
        reviewingSince: null,
        updatedAt: now
      }).where(eq(tasks.id, args.taskId));
      if (task.assigneeId != null) {
        await syncMemberStatus(db, task.assigneeId);
      }
      return { ok: true };
    }
  }),
  deleteMessage: defineAction({
    description: "Deletes exactly ONE group-chat message by id (task 141, the message bubble's right-click / long-press menu \u2192\u300C\u5220\u9664\u300D). Only that single row goes: neighbouring bubbles from the same sender, the other images of a multi-image send, and the rest of the conversation are untouched. Quote links pointing at the deleted message are cleared so no dangling quote chip remains, and the stage events that hung under that bubble go with it. There is no undo.",
    request: object({
      messageId: number2().int().positive()
    }),
    response: okResponse,
    handler: async (ctx, args) => {
      const db = ctx.db();
      const row = (await db.select({ id: messages.id }).from(messages).where(eq(messages.id, args.messageId)).limit(1))[0];
      if (!row)
        throw new Error("\u6D88\u606F\u4E0D\u5B58\u5728");
      await db.update(messages).set({ replyToId: null }).where(eq(messages.replyToId, args.messageId));
      await db.delete(stageEvents).where(eq(stageEvents.messageId, args.messageId));
      await db.delete(messages).where(eq(messages.id, args.messageId));
      return { ok: true };
    }
  }),
  updateSettings: defineAction({
    description: "Saves the CEO-edited console settings: the relay discipline text, the member command set (tokens, names, kinds, descriptions), and \u2014 when provided \u2014 the Enter-to-send preference, the sync-App-tasks preference, the number of recent messages included in relay packages, the \u81EA\u52A8\u9A8C\u6536\u65F6\u957F (autoAcceptHours, total hours a \u5F85\u9A8C\u6536 task may sit before it is auto-accepted; 0 disables auto-acceptance; applies immediately to cards already counting down, whose deadline is start + current setting), the \u5B50\u8FDB\u7A0B\u65E0\u54CD\u5E94\u5224\u5B9A (staleCheckSecs, one of 10/30/60 seconds; the out-of-app stale watcher re-reads it every time it schedules a check, so it applies immediately), and the \u72B6\u6001\u6761\u663E\u793A\u5F00\u5173 (showStageBar; default on \u2014 when off, the per-message stage status bar under chat bubbles is not shown; toggling it in settings saves immediately on its own and the chat UI refreshes at once, no save button or manual reload needed), and the \u81EA\u52A8\u6298\u53E0\u957F\u6587\u672C\u5F00\u5173 (collapseLongText; default on \u2014 when on, a text bubble longer than 8 lines collapses to 8 lines with an expand affordance that opens the full text in a preview-style popup; toggling it also saves immediately on its own like showStageBar), and the \u9884\u52A0\u8F7D\u539F\u56FE\u5F00\u5173 (prefetchOriginals; default OFF \u2014 when on, the client warms the original bytes of on-screen chat images in the background at idle time and lowest fetch priority so the preview opens instantly; toggling it also saves immediately on its own like showStageBar), and the \u65E0\u9650\u7EED\u804A switch and \u7EED\u804A\u5EF6\u8FDF (task 183: infiniteChatEnabled is an archived on/off setting like the others, written by this same save \u2014 saving it off IS the stop path: running loops end without another round, replies they already generated still post; every real flip posts its system notice into the group (\u300C\u65E0\u9650\u7EED\u804A\u5DF2\u5F00\u542F\u300D when saved on, \u300C\u65E0\u9650\u7EED\u804A\u5DF2\u5173\u95ED\u300D when saved off, task 184); infiniteChatDelaySecs is the 5\u201360 second wait, default 30, between a member's reply landing and the loop's next fetch/relay round, effective only while the switch is on). discipline and commands are optional so a single switch can be saved alone without rewriting the rest of the settings form.",
    request: object({
      discipline: string2().trim().min(1).max(8000).optional(),
      commands: array(commandOut).min(1).max(12).optional(),
      enterToSend: boolean2().optional(),
      syncAppTasks: boolean2().optional(),
      showStageBar: boolean2().optional(),
      collapseLongText: boolean2().optional(),
      prefetchOriginals: boolean2().optional(),
      relayContextCount: relayContextCountSchema.optional(),
      autoAcceptHours: autoAcceptHoursSchema.optional(),
      staleCheckSecs: staleCheckSecsSchema.optional(),
      infiniteChatEnabled: boolean2().optional(),
      infiniteChatDelaySecs: infiniteChatDelaySecsSchema.optional()
    }),
    response: okResponse,
    handler: async (ctx, args) => {
      const db = ctx.db();
      const rows = [];
      if (args.discipline !== undefined) {
        rows.push({ key: "discipline", value: args.discipline });
      }
      if (args.commands !== undefined) {
        rows.push({ key: "commands", value: JSON.stringify(args.commands) });
      }
      if (args.enterToSend !== undefined) {
        rows.push({ key: "enter_to_send", value: String(args.enterToSend) });
      }
      if (args.syncAppTasks !== undefined) {
        rows.push({ key: "sync_app_tasks", value: String(args.syncAppTasks) });
      }
      if (args.showStageBar !== undefined) {
        rows.push({ key: "show_stage_bar", value: String(args.showStageBar) });
      }
      if (args.collapseLongText !== undefined) {
        rows.push({ key: "collapse_long_text", value: String(args.collapseLongText) });
      }
      if (args.prefetchOriginals !== undefined) {
        rows.push({ key: "prefetch_originals", value: String(args.prefetchOriginals) });
      }
      if (args.relayContextCount !== undefined) {
        rows.push({ key: "relay_context_count", value: String(args.relayContextCount) });
      }
      if (args.autoAcceptHours !== undefined) {
        rows.push({ key: AUTO_ACCEPT_SETTING_KEY, value: String(args.autoAcceptHours) });
      }
      if (args.staleCheckSecs !== undefined) {
        rows.push({ key: STALE_CHECK_SETTING_KEY, value: String(args.staleCheckSecs) });
      }
      if (args.infiniteChatDelaySecs !== undefined) {
        rows.push({ key: INFINITE_CHAT_DELAY_SETTING_KEY, value: String(args.infiniteChatDelaySecs) });
      }
      for (const row of rows) {
        await setSetting(db, row.key, row.value);
      }
      if (args.infiniteChatEnabled !== undefined) {
        await setInfiniteChatEnabled(db, args.infiniteChatEnabled);
      }
      return { ok: true };
    }
  }),
  setInfiniteChat: defineAction({
    description: "Flips the \u65E0\u9650\u7EED\u804A (task 183) switch directly. The switch is an ordinary archived setting \u2014 the settings sheet normally writes it through updateSettings' save button; this action remains for agent-side callers. A real transition persists the flag and bumps sessionId (running loops see it at their next check and end without starting another round; a reply they already generated still posts), and every real transition posts its system notice into the group (\u300C\u65E0\u9650\u7EED\u804A\u5DF2\u5F00\u542F\u300D on off\u2192on, \u300C\u65E0\u9650\u7EED\u804A\u5DF2\u5173\u95ED\u300D on on\u2192off). Asking for the state it is already in is a no-op. Returns the resulting {enabled, sessionId, delaySecs}.",
    request: object({
      enabled: boolean2()
    }),
    response: infiniteChatStateSchema,
    handler: async (ctx, args) => {
      const db = ctx.db();
      return setInfiniteChatEnabled(db, args.enabled);
    }
  }),
  getInfiniteChatState: defineAction({
    description: "Returns the saved \u65E0\u9650\u7EED\u804A (task 183) switch state {enabled, sessionId, delaySecs}. A member relay loop polls this while waiting out the \u7EED\u804A\u5EF6\u8FDF (at least every 5 seconds) and checks it again before fetching/sending the next round: enabled=false or a sessionId different from the one its round started under means the CEO turned the switch off in settings and saved \u2014 the loop ends without starting another round, though a reply it already generated still posts into the group. delaySecs is the current saved \u7EED\u804A\u5EF6\u8FDF (5\u201360s), read fresh before each wait so a mid-loop settings change applies to the next round.",
    request: object({}),
    response: infiniteChatStateSchema,
    handler: async (ctx) => {
      const db = ctx.db();
      const { infiniteChat } = await loadSettings(db);
      return infiniteChat;
    }
  }),
  addMember: defineAction({
    description: "Pulls a new AI tool into the group with the minimum profile template (name, department, title, capabilities, credential status). The member joins immediately with a placeholder avatar; afterwards the member's avatar is set to its platform's official logo (a generated portrait only when the platform has no official logo) and a fuller personalized profile is filled in \u2014 neither ever blocks joining. platformKind / platformUrl record how the member's platform is reached (the generic route kind plus the member's own conversation URL on that platform); both are per-install data, maintainable later via updateMember or the profile card.",
    request: object({
      name: string2().trim().min(1).max(40),
      department: string2().trim().max(40),
      title: string2().trim().max(40),
      capabilities: string2().trim().max(500),
      credentialStatus: _enum(["saved", "none"]),
      credentialNote: string2().trim().max(200),
      profileNote: string2().trim().max(300).optional(),
      platformKind: platformKindArg,
      platformUrl: string2().trim().max(500).nullable().optional()
    }),
    response: object({ id: number2() }),
    async handler(ctx, args) {
      const db = ctx.db();
      const palette = ["#0a84ff", "#ff6482", "#4796e3", "#8e6fd8", "#30b0c7", "#ff9f0a", "#64d2ff", "#bf5af2"];
      const count = (await db.select().from(members)).length;
      const inserted = await db.insert(members).values({
        role: "tool",
        name: args.name,
        department: args.department,
        title: args.title,
        capabilities: args.capabilities,
        initials: args.name.slice(0, 1).toUpperCase(),
        color: palette[count % palette.length] ?? "#8e8e93",
        avatarKey: null,
        profileNote: args.profileNote ?? "",
        platformKind: args.platformKind ?? null,
        platformUrl: args.platformUrl ?? null,
        status: "idle",
        credentialStatus: args.credentialStatus,
        credentialNote: args.credentialNote,
        sortOrder: count
      }).returning({ id: members.id });
      const id = inserted[0]?.id;
      if (!id)
        throw new Error("addMember: insert returned no rows");
      await db.insert(messages).values({
        kind: "system",
        body: `${args.name}\uFF08${args.department || "\u65B0\u90E8\u95E8"}${args.title ? ` \xB7 ${args.title}` : ""}\uFF09\u5DF2\u52A0\u5165\u7FA4\u804A`
      });
      return { id };
    }
  }),
  updateMember: defineAction({
    description: "Edits a member's name, department, title, capabilities, profile note, avatar key, cover blob key, online status, credential status, or platform route (platformKind / platformUrl \u2014 how the member's platform is reached and the member's conversation URL there; platformUrl: null clears it back to 'open the platform home'). Also how the CEO renames himself. Passing coverBlobKey: null clears the member's profile cover back to the default.",
    request: object({
      id: number2().int().positive(),
      name: string2().trim().min(1).max(40).optional(),
      department: string2().trim().max(40).optional(),
      title: string2().trim().max(40).optional(),
      capabilities: string2().trim().max(500).optional(),
      profileNote: string2().trim().max(300).optional(),
      avatarKey: string2().trim().max(40).nullable().optional(),
      coverBlobKey: string2().trim().max(200).nullable().optional(),
      platformKind: platformKindArg,
      platformUrl: string2().trim().max(500).nullable().optional(),
      status: _enum(["idle", "working", "offline"]).optional(),
      credentialStatus: _enum(["saved", "none"]).optional(),
      credentialNote: string2().trim().max(200).optional()
    }),
    response: okResponse,
    handler: async (ctx, args) => {
      const db = ctx.db();
      const { id, ...fields } = args;
      const patch = {};
      if (fields.name !== undefined) {
        patch.name = fields.name;
        patch.initials = fields.name.slice(0, 1);
      }
      if (fields.department !== undefined)
        patch.department = fields.department;
      if (fields.title !== undefined)
        patch.title = fields.title;
      if (fields.capabilities !== undefined)
        patch.capabilities = fields.capabilities;
      if (fields.profileNote !== undefined)
        patch.profileNote = fields.profileNote;
      if (fields.avatarKey !== undefined)
        patch.avatarKey = fields.avatarKey;
      if (fields.coverBlobKey !== undefined)
        patch.coverBlobKey = fields.coverBlobKey;
      if (fields.platformKind !== undefined)
        patch.platformKind = fields.platformKind;
      if (fields.platformUrl !== undefined)
        patch.platformUrl = fields.platformUrl;
      if (fields.status !== undefined)
        patch.status = fields.status;
      if (fields.credentialStatus !== undefined)
        patch.credentialStatus = fields.credentialStatus;
      if (fields.credentialNote !== undefined)
        patch.credentialNote = fields.credentialNote;
      if (Object.keys(patch).length > 0) {
        await db.update(members).set(patch).where(eq(members.id, id));
      }
      return { ok: true };
    }
  }),
  reorderMembers: defineAction({
    description: "Persists the sidebar member order after a long-press drag reorder: orderedIds is the full roster in its new display order; each member's sort_order is rewritten to its index (getState already returns members ordered by sort_order, then id). Every member \u2014 CEO and GM included \u2014 can be reordered; this only changes display order, never roles. New members still append at the end (addMember sets sort_order to the roster count).",
    request: object({
      orderedIds: array(number2().int().positive()).min(1).max(200)
    }),
    response: okResponse,
    handler: async (ctx, args) => {
      const db = ctx.db();
      const existing = await db.select({ id: members.id }).from(members).where(isNull(members.removedAt));
      const existingIds = new Set(existing.map((m) => m.id));
      const seen = new Set;
      for (const id of args.orderedIds) {
        if (!existingIds.has(id))
          throw new Error("\u6210\u5458\u4E0D\u5B58\u5728");
        if (seen.has(id))
          throw new Error("\u6210\u5458\u987A\u5E8F\u5305\u542B\u91CD\u590D\u9879");
        seen.add(id);
      }
      if (seen.size !== existingIds.size)
        throw new Error("\u6210\u5458\u987A\u5E8F\u4E0D\u5B8C\u6574");
      for (let i = 0;i < args.orderedIds.length; i++) {
        await db.update(members).set({ sortOrder: i }).where(eq(members.id, args.orderedIds[i]));
      }
      return { ok: true };
    }
  }),
  removeMember: defineAction({
    description: "Soft-removes a tool member from the group (the CEO and GM cannot be removed): stamps members.removed_at, deletes his quota entries and any live typing signals, and posts a leave notice. History is preserved with attribution intact \u2014 his past messages keep their sender and his past tasks keep their assignee, and getState still resolves his name/avatar for those rows; he disappears from the sidebar roster, the @ picker, @\u6240\u6709\u4EBA / broadcast / infinite-chat dispatch lists, employee cards and relay routes, and can no longer post, be dispatched to, take new tasks, or have quotas refreshed.",
    request: object({ id: number2().int().positive() }),
    response: okResponse,
    handler: async (ctx, args) => {
      const db = ctx.db();
      const member = (await db.select().from(members).where(eq(members.id, args.id)).limit(1))[0];
      if (!member)
        throw new Error("\u6210\u5458\u4E0D\u5B58\u5728");
      if (member.role !== "tool")
        throw new Error("CEO \u4E0E Muse \u4E0D\u80FD\u79FB\u51FA\u7FA4\u804A");
      if (member.removedAt)
        throw new Error("\u8BE5\u6210\u5458\u5DF2\u79FB\u51FA\u7FA4\u804A");
      await db.delete(quotas).where(eq(quotas.memberId, args.id));
      await db.delete(typingSignals).where(eq(typingSignals.memberId, args.id));
      await db.update(members).set({ removedAt: new Date, status: "offline" }).where(eq(members.id, args.id));
      await db.insert(messages).values({
        kind: "system",
        body: `${member.name} \u5DF2\u79FB\u51FA\u7FA4\u804A`
      });
      return { ok: true };
    }
  }),
  refreshMemberQuota: defineAction({
    description: "Refreshes ONE member's platform quota only (the profile card's \u66F4\u65B0 button): spawns an on-duty assistant that reads that single platform by its verified method (README \xA79 \u2014 Gemini usage page, MiniMax platform balance, Codex session rate_limits, Doubao generation quota) and writes the real numbers back through upsertQuota, then reports briefly in the group as Muse. A \u672C\u4EBA\u8D26\u53F7\u5E73\u53F0\u6258\u7BA1 member (Bilibili) refreshes account stats via setAccountStats instead, and the report is posted under that member's own identity with no assistant number \u2014 never as Muse (CEO correction, 2026-12-17, task 228). Platforms with no readable number (Muse ledger, DeepSeek free chat) spawn nothing and return a note for the card to show. Never touches any other member's quotas and never invents a number.",
    request: object({
      memberId: number2().int().positive()
    }),
    response: refreshQuotaResponse,
    handler: async (ctx, args) => {
      const db = ctx.db();
      const member = (await db.select().from(members).where(eq(members.id, args.memberId)).limit(1))[0];
      if (!member)
        throw new Error("\u6210\u5458\u4E0D\u5B58\u5728");
      if (member.removedAt) {
        return { ok: true, spawned: false, note: "\u8BE5\u6210\u5458\u5DF2\u79FB\u51FA\u7FA4\u804A\uFF0C\u65E0\u6CD5\u5237\u65B0\u3002" };
      }
      const plan = quotaRefreshPlan(member);
      if ("note" in plan) {
        return { ok: true, spawned: false, note: plan.note };
      }
      let assistantNo = null;
      try {
        assistantNo = await nextAssistantNo(db);
      } catch {
        try {
          assistantNo = await peekAssistantNo(db);
        } catch {
          assistantNo = null;
        }
      }
      const no = assistantNo ?? 1;
      const gm = (await db.select().from(members).where(eq(members.role, "gm")).limit(1))[0];
      const gmId = gm?.id ?? 2;
      const ceoRow = (await db.select().from(members).where(eq(members.role, "ceo")).limit(1))[0];
      const ceoTitle = ceoRow ? `${ceoRow.name}\u603B` : "CEO";
      const quotaRows = await db.select().from(quotas).where(eq(quotas.memberId, member.id)).orderBy(asc(quotas.sortOrder), asc(quotas.id));
      const quotaLines = quotaRows.length > 0 ? quotaRows.map((q) => `- id=${q.id} \u6807\u7B7E=${q.label} \u7C7B\u578B=${q.kind} total=${q.total ?? "\u65E0"} used=${q.used ?? "\u65E0"} \u5355\u4F4D=${q.unit || "\uFF08\u7A7A\uFF09"} resetNote=${q.resetNote || "\uFF08\u7A7A\uFF09"}`).join(`
`) : '\uFF08\u6682\u65E0\u6761\u76EE\uFF1A\u8BFB\u5230\u771F\u5B9E\u6570\u5B57\u540E\u6309\u5E73\u53F0\u8BA1\u8D39\u65B9\u5F0F\u65B0\u5EFA\u2014\u2014\u767E\u5206\u6BD4\u7A97\u53E3 kind=window\u3001total=100\u3001used=\u5DF2\u7528\u767E\u5206\u6BD4\u3001unit="%"\uFF1B\u4F59\u989D kind=credits\u3001total=\u4F59\u989D\u3001used=0\uFF1B\u5269\u4F59\u6B21\u6570 kind=credits\u3001total=\u5269\u4F59\u6570\u3001used=0\u3001unit \u7528\u300C\u6B21\u300D\u6216\u5E73\u53F0\u539F\u8BA1\u6570\u5355\u4F4D\uFF09';
      const hosted = isHostedMember(member);
      const pkg = [
        hosted ? `\u4F60\u662F\u8D1F\u8D23\u672C\u4EBA\u8D26\u53F7\u5E73\u53F0\u6258\u7BA1\u6210\u5458\u300C${member.name}\u300D\u7684\u5B50\u8FDB\u7A0B\uFF08\u5185\u90E8\u7F16\u53F7 ${no}\uFF0C\u7F16\u53F7\u53EA\u505A\u5185\u90E8\u5173\u8054\u3001\u7EDD\u4E0D\u51FA\u73B0\u5728\u7FA4\u91CC\uFF09\uFF0C\u7531 ${ceoTitle} \u5728 ${member.name} \u7684\u8D44\u6599\u5361\u70B9\u51FB\u300C\u66F4\u65B0\u300D\u6D3E\u751F\u2014\u2014\u8FD9\u662F\u660E\u786E\u7684\u8D26\u53F7\u6570\u636E\u8BF7\u6C42\uFF0C\u5C5E\u4E8E\u4ED6\u672C\u4EBA\u7684\u8D26\u53F7\u4E8B\u52A1\u3002\u4F60\u5728\u7FA4\u91CC\u7684\u4E00\u5207\u53EF\u89C1\u6C47\u62A5\u90FD\u4EE5 ${member.name} \u672C\u4EBA\u8EAB\u4EFD\u3001\u4ED6\u672C\u4EBA\u53E3\u543B\u53D1\u51FA\uFF08memberPost \u7684 memberId \u4F20 ${member.name} \u7684 id=${member.id}\u3001\u7EDD\u4E0D\u5E26 assistantNo\uFF09\uFF0C\u53EA\u62A5\u8D26\u53F7\u6570\u636E\u7B49\u5DE5\u4F5C\u4E8B\u5B9E\u3001\u4E0D\u56DE\u4E3B\u89C2\u6027\u5185\u5BB9\u6216\u95F2\u804A\uFF0C\u7EDD\u4E0D\u4EE5 Muse \u8EAB\u4EFD\u4EE3\u53D1\u3001\u7EDD\u4E0D\u5199\u6210\u300C${member.name} \u6570\u636E\u5DF2\u66F4\u65B0\u300D\u8FD9\u79CD\u7B2C\u4E09\u4EBA\u79F0\u64AD\u62A5\u3002\u767B\u5F55\u53EA\u5C1D\u8BD5\u4E00\u6B21\uFF0C\u9047\u9A8C\u8BC1\u4FDD\u4F4F\u540C\u4E00\u4F1A\u8BDD\u539F\u5730\u7B49\u5F85\u6279\u51C6\uFF0C\u7EDD\u4E0D\u53CD\u590D\u91CD\u5F00\u767B\u5F55\u3002` : `\u4F60\u662F ${gm?.name ?? "Muse"} \u7684\u5206\u8EAB\u5B50\u8FDB\u7A0B\uFF08\u5185\u90E8\u7F16\u53F7 ${no}\uFF09\uFF0C\u7531 ${ceoTitle} \u5728\u6210\u5458\u8D44\u6599\u5361\u70B9\u51FB\u300C\u66F4\u65B0\u300D\u6D3E\u751F\u3002\u4F60\u5728\u7FA4\u91CC\u7684\u6C47\u62A5\u4EE5 ${gm?.name ?? "Muse"} \u672C\u4EBA\u8EAB\u4EFD\u53D1\u51FA\uFF08memberPost \u7684 memberId \u4F20 Muse \u7684 id=${gmId} \u5E76\u5E26 assistantNo=${no}\u2014\u2014\u7F16\u53F7\u53EA\u505A\u5185\u90E8\u5173\u8054\uFF0C\u7FA4\u91CC\u5448\u73B0\u4E3A Muse \u672C\u4EBA\uFF09\uFF0C\u7EDD\u4E0D\u4EE5\u4EFB\u4F55\u5176\u4ED6\u6210\u5458\u7684\u540D\u4E49\u53D1\u8A00\u3002`,
        "",
        `\u3010\u4EFB\u52A1\u3011\u53EA\u5237\u65B0\u6210\u5458\u300C${member.name}\u300D\uFF08memberId=${member.id}\uFF09\u8FD9\u4E00\u4E2A\u5E73\u53F0\u7684\u6570\u636E\uFF08AI \u5DE5\u5177\u6210\u5458\u662F\u989D\u5EA6\uFF1B\u672C\u4EBA\u8D26\u53F7\u5E73\u53F0\u6258\u7BA1\u6210\u5458\u662F\u8D26\u53F7\u6570\u636E\uFF0C\u7528 setAccountStats \u5199\u5165\u3001\u4E0D\u7528 upsertQuota\uFF09\u3002\u4E0D\u8981\u78B0\u4EFB\u4F55\u5176\u4ED6\u6210\u5458\uFF0C\u4E0D\u8981\u5EFA\u4EFB\u52A1\uFF0C\u4E0D\u8981\u53D1\u591A\u4F59\u6D88\u606F\u3002`,
        "",
        `\u3010\u5DF2\u9A8C\u8BC1\u8BFB\u6CD5\u3011${plan.method}`,
        "",
        "\u3010\u8BE5\u6210\u5458\u73B0\u6709\u989D\u5EA6\u6761\u76EE\u3011",
        quotaLines,
        "",
        "\u3010\u5199\u5165\u89C4\u5219\u3011\u8BFB\u5230\u771F\u5B9E\u6570\u5B57\u540E\uFF0C\u7528\u672C\u5E94\u7528\u52A8\u4F5C upsertQuota\uFF08artifact \u52A8\u4F5C\uFF0Cslug=musekong-zhi-tai\uFF09\u9010\u6761\u66F4\u65B0\uFF1A\u5DF2\u6709\u6761\u76EE\u5E26\u539F id\u3001label\u3001kind\u3001unit \u4E0D\u53D8\uFF0C\u53EA\u628A total / used / resetNote \u6539\u4E3A\u771F\u5B9E\u8BFB\u6570\u2014\u2014\u767E\u5206\u6BD4\u7A97\u53E3\uFF1Atotal=100\u3001used=\u5DF2\u7528\u767E\u5206\u6BD4\uFF1B\u4F59\u989D\uFF1Atotal=\u4F59\u989D\u3001used=0\uFF1B\u5269\u4F59\u6B21\u6570\uFF1Atotal=\u5269\u4F59\u6570\u3001used=0\u3002resetNote \u53EA\u5199\u91CD\u7F6E\u90E8\u5206\uFF08\u5982\u300C12\u670814\u65E5 20:12 \u91CD\u7F6E\u300D\u300C10:45 \u91CD\u7F6E\u300D\uFF09\uFF0C\u7D27\u51D1\u5199\u6CD5\u3001\u6570\u5B57\u4E0E\u300C\u6708/\u65E5\u300D\u4E4B\u95F4\u4E0D\u7559\u7A7A\u683C\uFF1B\u6CA1\u6709\u91CD\u7F6E\u65F6\u95F4\u5C31\u7559\u7A7A\u5B57\u7B26\u4E32\u3002\u66F4\u65B0\u6233\u7531\u7CFB\u7EDF\u6309 updatedAt \u81EA\u52A8\u751F\u6210\uFF0C\u4E0D\u8981\u5199\u8FDB\u4EFB\u4F55\u5B57\u6BB5\u3002",
        "",
        "\u3010\u7EA2\u7EBF\u3011\u8BFB\u4E0D\u5230\u3001\u767B\u5F55\u5361\u4F4F\u6216\u5E73\u53F0\u6253\u4E0D\u5F00\uFF1A\u7EDD\u4E0D\u7F16\u6570\u5B57\u3001\u7EDD\u4E0D\u6539\u52A8\u4EFB\u4F55\u989D\u5EA6\uFF0C\u76F4\u63A5\u8FDB\u5165\u6C47\u62A5\u8BF4\u660E\u5361\u70B9\u3002",
        "",
        hosted ? `\u3010\u6C47\u62A5\u3011\u5B8C\u6210\u540E\u5728\u7FA4\u91CC\u4EE5 ${member.name} \u672C\u4EBA\u8EAB\u4EFD\u53D1\u4E00\u6761\u7B80\u77ED\u6D88\u606F\uFF08memberPost\uFF1AmemberId=${member.id}\u3001\u7EDD\u4E0D\u5E26 assistantNo\u3001kind=chat\uFF09\uFF0C\u7528\u4ED6\u672C\u4EBA\u53E3\u543B\u53EA\u62A5\u5DE5\u4F5C\u4E8B\u5B9E\uFF1A\u6210\u529F\u65F6\u5982\u300C${ceoTitle}\uFF0C\u6211\u7684\u8D26\u53F7\u6570\u636E\u5DF2\u66F4\u65B0\uFF1A\u300D\u5E76\u5E26\u4E0A\u8BFB\u5230\u7684\u5173\u952E\u6570\u5B57\uFF1B\u5361\u4F4F\u65F6\u540C\u6837\u4EE5\u4ED6\u672C\u4EBA\u8EAB\u4EFD\u4E00\u6761\uFF0C\u53EA\u8BF4\u660E\u5361\u5728\u54EA\u7684\u4E8B\u5B9E\uFF08\u5982\u767B\u5F55\u5931\u6548\u3001\u5E73\u53F0\u63D0\u793A\u539F\u6587\u3001\u9700\u8981 ${ceoTitle} \u505A\u4EC0\u4E48\uFF09\uFF0C\u4E0D\u52A0\u4E3B\u89C2\u610F\u89C1\u3002\u4E00\u6761\u5373\u53EF\uFF0C\u4E0D\u8981\u5237\u5C4F\u3002` : `\u3010\u6C47\u62A5\u3011\u5B8C\u6210\u540E\u5728\u7FA4\u91CC\u4EE5 Muse \u8EAB\u4EFD\u53D1\u4E00\u6761\u7B80\u77ED\u6D88\u606F\uFF08memberPost\uFF1AmemberId=${gmId}\u3001assistantNo=${no}\u3001kind=chat\uFF09\uFF1A\u6210\u529F\u65F6\u4E00\u53E5\u8BDD\u300C${member.name} \u6570\u636E\u5DF2\u66F4\u65B0\u300D\u5E76\u5E26\u4E0A\u8BFB\u5230\u7684\u5173\u952E\u6570\u5B57\uFF1B\u5361\u4F4F\u65F6\u540C\u6837\u4E00\u6761\uFF0C\u8BF4\u660E\u5361\u5728\u54EA\u3002\u4E00\u6761\u5373\u53EF\uFF0C\u4E0D\u8981\u5237\u5C4F\u3002`
      ].join(`
`);
      try {
        const result = await ctx.agent.spawnTask(pkg, {
          expectsAction: "memberPost",
          dedupeKey: `quota-${member.id}`
        });
        if (!result.ok) {
          return { ok: true, spawned: false, note: `\u5237\u65B0\u6D3E\u53D1\u5931\u8D25\uFF1A${result.error}` };
        }
      } catch (e) {
        return {
          ok: true,
          spawned: false,
          note: `\u5237\u65B0\u6D3E\u53D1\u5931\u8D25\uFF1A${e instanceof Error ? e.message : String(e)}`
        };
      }
      return { ok: true, spawned: true, note: "\u5DF2\u6D3E\u5904\u7406\u8FDB\u7A0B\u5355\u72EC\u5237\u65B0\u8BE5\u6210\u5458\u989D\u5EA6\uFF0C\u8BFB\u5230\u771F\u5B9E\u6570\u5B57\u540E\u81EA\u52A8\u66F4\u65B0\u3002" };
    }
  }),
  upsertQuota: defineAction({
    description: "Creates or updates one quota entry for a member (window or credits kind, with total/used amounts).",
    request: object({
      id: number2().int().positive().optional(),
      memberId: number2().int().positive(),
      label: string2().trim().min(1).max(40),
      kind: _enum(["window", "credits"]),
      total: number2().min(0).nullable(),
      used: number2().min(0).nullable(),
      unit: string2().trim().max(10),
      resetNote: string2().trim().max(100)
    }),
    response: okResponse,
    handler: async (ctx, args) => {
      const db = ctx.db();
      const values = {
        memberId: args.memberId,
        label: args.label,
        kind: args.kind,
        total: args.total,
        used: args.used,
        unit: args.unit,
        resetNote: args.resetNote,
        updatedAt: new Date
      };
      if (args.id) {
        await db.update(quotas).set(values).where(eq(quotas.id, args.id));
      } else {
        const existing = await db.select().from(quotas).where(eq(quotas.memberId, args.memberId));
        await db.insert(quotas).values({ ...values, sortOrder: existing.length });
      }
      return { ok: true };
    }
  }),
  setAccountStats: defineAction({
    description: "GM maintenance: writes a \u672C\u4EBA\u8D26\u53F7\u5E73\u53F0\u6258\u7BA1 member's account stats (\u7C89\u4E1D/\u5173\u6CE8/\u64AD\u653E/\u83B7\u8D5E/\u6295\u7A3F\u2026) shown on the profile card instead of quota. Stats are label/value string pairs exactly as the platform backend displays them; stamps accountStatsUpdatedAt. Never invent numbers \u2014 only values actually read from the platform.",
    request: object({
      memberId: number2().int().positive(),
      stats: array(object({
        label: string2().trim().min(1).max(30),
        value: string2().trim().min(1).max(30)
      })).max(12)
    }),
    response: okResponse,
    handler: async (ctx, args) => {
      const db = ctx.db();
      const [member] = await db.update(members).set({ accountStats: JSON.stringify(args.stats), accountStatsUpdatedAt: new Date }).where(eq(members.id, args.memberId)).returning({ id: members.id });
      if (!member)
        throw new Error("\u6210\u5458\u4E0D\u5B58\u5728");
      return { ok: true };
    }
  }),
  deleteQuota: defineAction({
    description: "Deletes one quota entry from a member.",
    request: object({ id: number2().int().positive() }),
    response: okResponse,
    handler: async (ctx, args) => {
      const db = ctx.db();
      await db.delete(quotas).where(eq(quotas.id, args.id));
      return { ok: true };
    }
  }),
  setPlatformRoutes: defineAction({
    description: "GM maintenance: bulk-sets members' platform routes (platformKind + platformUrl) matched by member name among tool members \u2014 the install-time / roster-migration path for recording how each member's platform is reached and the member's own conversation URL there, as per-install data (never hardcoded in code). Entries whose name matches no tool member are skipped and reported in `skipped`.",
    request: object({
      entries: array(object({
        name: string2().trim().min(1).max(40),
        platformKind: platformKindArg,
        platformUrl: string2().trim().max(500).nullable().optional()
      })).min(1).max(50)
    }),
    response: object({ updated: number2(), skipped: array(string2()) }),
    handler: async (ctx, args) => {
      const db = ctx.db();
      let updated = 0;
      const skipped = [];
      for (const entry of args.entries) {
        const member = (await db.select().from(members).where(and(eq(members.role, "tool"), eq(members.name, entry.name))).limit(1))[0];
        if (!member) {
          skipped.push(entry.name);
          continue;
        }
        const patch = {};
        if (entry.platformKind !== undefined)
          patch.platformKind = entry.platformKind;
        if (entry.platformUrl !== undefined)
          patch.platformUrl = entry.platformUrl;
        if (Object.keys(patch).length > 0) {
          await db.update(members).set(patch).where(eq(members.id, member.id));
          updated += 1;
        }
      }
      return { updated, skipped };
    }
  })
};
export {
  Actions
};
