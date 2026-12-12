import * as THREE from 'three';
import { ToneMappingEffect, ToneMappingMode } from 'postprocessing';
import { wrapEffect } from '@react-three/postprocessing';
import { DISPLAY_SHOULDER_STRENGTH, DISPLAY_TOE_STRENGTH } from '../../constants/colorGrade';
import { onVisualTerm } from '../../runtime/visualTerms';

/** Stock define value for NEUTRAL, checked so a library change is loud. */
const STOCK_NEUTRAL = 'NeutralToneMapping(texel)';
/** `LiftedNeutralToneMapping` comes from the installed chunk (displayToeToneMapping.ts). */
export const LIFTED_NEUTRAL = 'LiftedNeutralToneMapping(texel,toeStrength,litHueTrue,litShoulder)';

/**
 * The long display shoulder (`constants/colorGrade.ts`, DISPLAY SHOULDER) on the
 * composer tiers: the `litShoulder` term, 1 as shipped, 0 for Neutral's own
 * shoulder and the grade's straight line on the same page.
 */
onVisualTerm('litShoulder', (value) => {
  DISPLAY_SHOULDER_STRENGTH.value = Math.min(1, Math.max(0, value));
});

/**
 * The hue-true toe's mix on the composer tiers (`constants/colorGrade.ts`,
 * HUE-TRUE TOE): the `litHueTrueToe` visual term, 1 as shipped, 0 for stock
 * Neutral on the same page. A uniform, so the switch costs no recompile.
 */
export const HUE_TRUE_TOE = new THREE.Uniform(1);
onVisualTerm('litHueTrueToe', (value) => {
  HUE_TRUE_TOE.value = Math.min(1, Math.max(0, value));
});

/**
 * The composer's tone mapping with the night toe's dark-pixel lift. In NEUTRAL
 * mode the effect calls the lifted operator at the shared
 * `DISPLAY_TOE_STRENGTH` uniform (`nightToeStrength`, exactly 0 by day, so the
 * day image is stock Neutral bit for bit). Every other mode is untouched, which
 * keeps the LINEAR diagnostic (`setDisplayDiagnostics`) scene-referred.
 * `postprocessing` prefixes the uniform name inside the define value, as it
 * does inside the shader text.
 * Working if night fill-only faces read a few levels above void, hue kept,
 * while a med-12 paired control changes no pixel.
 */
export class DisplayToneMappingEffect extends ToneMappingEffect {
  constructor(options?: ConstructorParameters<typeof ToneMappingEffect>[0]) {
    super(options);
    // postprocessing prefixes uniform names but never declares them.
    this.setFragmentShader(
      `uniform float toeStrength;\nuniform float litHueTrue;\nuniform float litShoulder;\n${this.getFragmentShader()}`
    );
    this.uniforms.set('toeStrength', DISPLAY_TOE_STRENGTH);
    this.uniforms.set('litHueTrue', HUE_TRUE_TOE);
    this.uniforms.set('litShoulder', DISPLAY_SHOULDER_STRENGTH);
    this.liftNeutral();
  }

  override get mode(): ToneMappingMode {
    return super.mode;
  }

  override set mode(value: ToneMappingMode) {
    super.mode = value;
    this.liftNeutral();
  }

  private liftNeutral(): void {
    if (this.defines.get('toneMapping(texel)') !== STOCK_NEUTRAL) return;
    this.defines.set('toneMapping(texel)', LIFTED_NEUTRAL);
    this.setChanged();
  }
}

export const DisplayToneMapping = wrapEffect(DisplayToneMappingEffect);
