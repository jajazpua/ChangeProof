"""Add only positive fixture cases to the two disposable pinned comparison copies.
The historical test source and its 18-test guard remain unchanged.
"""
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from xml.etree import ElementTree as ET

TEST=Path('tests/Functional/McpTest.php')
PIN='38758682e451a503f8618d55f83a5ea8af716106eb2352c879ee5cb6e8140c40'
SUITE=r'ApiPlatform\Tests\Functional\McpTest'
NAMES={'testChangeProof8873ValidAlphaIdentifier':6,
       'testChangeProof8873ValidAlphanumericIdentifier':6,
       'testChangeProof8873RepeatedValidCallsRemainDistinct':21,
       'testChangeProof8873DiscoveryRemainsStableAfterValidCall':19}
WATCH=('composer.lock','composer.json','phpunit.xml.dist','src/Mcp/JsonSchema/ToolInputSchemaFactory.php')

def require(ok,msg):
    if not ok:raise ValueError(msg)
def sha(raw):return hashlib.sha256(raw).hexdigest()
def inject(original,fragment):
    require(sha(original)==PIN,'pinned existing integration test differs')
    require(b'<?php' not in fragment and b'?>' not in fragment,'fragment must contain class methods only')
    require(all(name.encode() in fragment for name in NAMES),'missing scenario declaration')
    trimmed=original.rstrip()
    require(trimmed.endswith(b'}') and b'testChangeProof8873' not in original,'unexpected existing source')
    return trimmed[:-1]+b'\n'+fragment.strip(b'\n')+b'\n}\n'
def total(d,key):
    v=d.get(key,'')
    require(isinstance(v,str) and re.fullmatch(r'[0-9]{1,8}',v) is not None,'invalid JUnit count')
    return int(v)
def guard(raw):
    require(len(raw)<=2*1024*1024 and not re.search(rb'<!\s*(?:DOCTYPE|ENTITY)',raw,re.I),'unsupported XML')
    doc=ET.fromstring(raw)
    require(doc.tag=='testsuites' and len(doc)==1,'unexpected JUnit root')
    suite=doc[0];require(suite.tag=='testsuite' and suite.get('name')==SUITE,'unexpected test class')
    require(total(suite.attrib,'tests')==len(NAMES),'wrong JUnit test count')
    require(all(total(suite.attrib,k)==0 for k in ('failures','errors','skipped')),'unsuccessful JUnit test')
    cases={}
    for row in suite:
        name=row.get('name')
        require(row.tag=='testcase' and name in NAMES and name not in cases,'unknown/duplicate case')
        require(row.get('class')==SUITE or row.get('classname')==SUITE,'unexpected case class')
        require(not list(row),'case contains skipped/failure/other outcome')
        assertions=total(row.attrib,'assertions')
        require(assertions>=NAMES[name],'too few assertions')
        cases[name]=assertions
    require(set(cases)==set(NAMES) and sum(cases.values())==total(suite.attrib,'assertions'),'incomplete/inconsistent JUnit')
    return {'tests':len(cases),'assertions':sum(cases.values()),'cases':cases,'failures':0,'errors':0,'skipped':0}

def capture(args,root,path):
    with path.open('wb') as log:
        result=subprocess.run(args,cwd=root,stdout=log,stderr=subprocess.STDOUT,env={**os.environ,'APP_ENV':'test','APP_PHPUNIT':'true'},check=False,timeout=240)
    return result.returncode

def run_variant(root,fragment,out):
    out.mkdir();test=root/TEST;original=test.read_bytes();expanded=inject(original,fragment)
    before={name:sha((root/name).read_bytes()) for name in WATCH}
    result={'status':'NOT_RUN','historical_test_sha256':sha(original),'expanded_test_sha256':sha(expanded),'exit_code':None}
    try:
        test.write_bytes(expanded)
        require(capture(['php','-l',str(TEST)],root,out/'syntax.log')==0,'PHP syntax failed')
        result['exit_code']=capture(['php','vendor/bin/phpunit','--configuration','phpunit.xml.dist','--colors=never',
             '--fail-on-skipped','--fail-on-incomplete','--fail-on-risky','--fail-on-warning','--filter','testChangeProof8873',
             '--log-junit',str(out/'junit.xml'),str(TEST)],root,out/'phpunit.log')
        require(result['exit_code']==0,'PHPUnit status not successful')
        result['junit']=guard((out/'junit.xml').read_bytes())
        require(test.read_bytes()==expanded,'expanded test source changed')
        require(before=={name:sha((root/name).read_bytes()) for name in WATCH},'pinned files changed')
        result['status']='PASS'
    except (OSError,ValueError,subprocess.TimeoutExpired,ET.ParseError) as e:
        result['status']='FAIL_OR_INCOMPLETE';result['reason']=type(e).__name__+': '+str(e)
    finally:
        test.write_bytes(original)
        result['historical_source_restored']=test.read_bytes()==original
        (out/'result.json').write_text(json.dumps(result,indent=2)+'\n')
    return result

def main():
    a=argparse.ArgumentParser(description=__doc__)
    a.add_argument('--workdir',type=Path,required=True);a.add_argument('--reports',type=Path,required=True)
    args=a.parse_args();work=args.workdir.resolve();out=args.reports.resolve()
    require(not out.exists(),'new report folder required')
    case_file=Path(__file__).with_name('PositiveCases.inc')
    fragment=case_file.read_bytes()
    out.mkdir()
    results={n:run_variant(work/n,fragment,out/n) for n in ('baseline','fixed')}
    ok=all(v['status']=='PASS' and v['historical_source_restored'] for v in results.values())
    ok=ok and results['baseline']['expanded_test_sha256']==results['fixed']['expanded_test_sha256']
    if ok:ok=results['baseline']['junit']['cases']==results['fixed']['junit']['cases']
    summary={'status':'PASS' if ok else 'FAIL_OR_INCOMPLETE','scope':'Four positive PHPUnit cases on each disposable copy; no live endpoints',
             'case_source_sha256':sha(fragment),'variants':results}
    (out/'expanded-result.json').write_text(json.dumps(summary,indent=2)+'\n')
    print(json.dumps(summary,indent=2))
    return 0 if ok else 1
if __name__=='__main__':sys.exit(main())
