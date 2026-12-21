import fs from 'node:fs';
import path from 'node:path';

export const reviewLabel='generated repair — review the diff';

// Render diagnostic edits in application order, including multiline replacements.
// This is a review document, never an executable patch.
export function reviewDiff(plan){
  const lines=[reviewLabel,'Review only. Original line numbers.'];
  for(const entry of plan.entries){
    if(!entry.edits.length)continue;
    lines.push('', '--- '+entry.file,'+++ candidate/'+entry.name);
    for(const edit of entry.edits){
      lines.push('@@ line '+edit.line+' · '+edit.rule+' @@');
      for(const [prefix,value] of [['-',edit.before],['+',edit.after]])
        for(const line of value.split('\n'))lines.push(prefix+line.replace(/\r$/,''));
    }
  }
  if(plan.paymentHeader){
    lines.push('', 'Handlers: '+plan.legacyHandlers.join(', '),'+ dependency: macro.h',
      '+ '+plan.paymentHeader.url,'+ SHA-256 '+plan.paymentHeader.sha256);
  }
  return lines.join('\n')+'\n';
}

// Inspection runs in a separate process. Carry the review flag into its portable JSON.
export function candidateReview(file){
  if(!file)return;
  let dir=path.dirname(fs.realpathSync(file));
  while(dir!==path.dirname(dir)){
    if(path.basename(dir)==='repair'){
      const diff=path.join(dir,'review.diff');
      if(fs.existsSync(diff)||fs.existsSync(path.join(dir,'..','repair.json')))
        return {label:reviewLabel,diff,deployable:false};
    }
    dir=path.dirname(dir);
  }
}

export function requireReviewedBuild(evidence,file){
  const review=evidence?.repair||candidateReview(file);
  if(review)throw new Error(reviewLabel+' ('+(review.diff??'repair/review.diff')+'). Apply reviewed edits to the project and rebuild without --repair before deployment.');
}
