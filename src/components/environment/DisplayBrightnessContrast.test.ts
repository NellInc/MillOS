import { describe, expect, it } from 'vitest';
import { BrightnessContrastEffect } from 'postprocessing';
import { DisplayBrightnessContrastEffect } from './DisplayBrightnessContrast';
import {
  COLOR_GRADE,
  DISPLAY_SHOULDER,
  DISPLAY_SHOULDER_STRENGTH,
  DISPLAY_TOE,
  DISPLAY_TOE_STRENGTH,
} from '../../constants/colorGrade';

describe('display brightness/contrast toe', () => {
  it('keeps the stock line and replaces only the output', () => {
    const stock = new BrightnessContrastEffect(COLOR_GRADE);
    const toe = new DisplayBrightnessContrastEffect(COLOR_GRADE);
    const source = toe.getFragmentShader();
    const stockSource = stock.getFragmentShader();
    const lineEnd = stockSource.indexOf('outputColor=');
    expect(
      source.startsWith(
        stockSource.slice(0, lineEnd).replace(
          'uniform float contrast;',
          // litShoulder: the long shoulder's top knee joined the toe's uniforms.
          'uniform float contrast;uniform float toeKnee;uniform float toeStrength;uniform float litShoulder;'
        )
      )
    ).toBe(true);
    expect(source).toContain('float toeWeight=clamp(toeStrength,0.0,1.0);');
    expect(source).toContain('if(lift<0.0&&toeWeight>0.0){');
    expect(source).toContain('graded=mix(graded,toe,below*toeWeight);');
    const top = DISPLAY_SHOULDER.contrastKnee.toFixed(4);
    expect(source).toContain(`float litY0=${top}*gain+lift;`);
    expect(source).toContain('graded=mix(graded,litBent,litAbove*litTopWeight);');
    expect(source).not.toContain('outputColor=vec4(color+vec3(0.5),inputColor.a);');
    stock.dispose();
    toe.dispose();
  });

  it('keeps the encoded input, blend and uniform contracts, and shares the toggle', () => {
    const stock = new BrightnessContrastEffect(COLOR_GRADE);
    const toe = new DisplayBrightnessContrastEffect(COLOR_GRADE);
    expect(toe.inputColorSpace).toBe(stock.inputColorSpace);
    expect(toe.outputColorSpace).toBe(stock.outputColorSpace);
    expect(toe.blendMode.blendFunction).toBe(stock.blendMode.blendFunction);
    expect(toe.uniforms.get('contrast')?.value).toBe(COLOR_GRADE.contrast);
    expect(toe.uniforms.get('toeKnee')?.value).toBe(DISPLAY_TOE.knee);
    // One shared uniform object, so a single write toggles every instance.
    expect(toe.uniforms.get('toeStrength')).toBe(DISPLAY_TOE_STRENGTH);
    expect(toe.uniforms.get('litShoulder')).toBe(DISPLAY_SHOULDER_STRENGTH);
    stock.dispose();
    toe.dispose();
  });
});
