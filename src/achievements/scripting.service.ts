// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import vm from 'node:vm';
import { Injectable } from '@nestjs/common';

const TIME_LIMIT_MS = 250;

/**
 * Runs the scripts of the database. They belong to the operator, so node:vm with a time limit protects from
 * mistakes; it is not a sandbox.
 */
@Injectable()
export class ScriptingService {
  /** Only database texts are compiled, so the data bounds the cache. */
  private readonly scripts = new Map<string, vm.Script>();

  compile(source: string): vm.Script {
    let script = this.scripts.get(source);
    if (script === undefined) {
      script = new vm.Script(source);
      this.scripts.set(source, script);
    }
    return script;
  }

  /** The bindings object itself becomes the context, so scripts run on the same one share it. */
  eval(script: string, bindings: Record<string, unknown>): unknown {
    const context = vm.isContext(bindings) ? bindings : vm.createContext(bindings);
    return this.compile(script).runInContext(context, { timeout: TIME_LIMIT_MS });
  }
}
