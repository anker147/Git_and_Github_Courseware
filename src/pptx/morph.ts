/**
 * 平滑切换。写在每一页（第一页除外）的 </p:clrMapOvr> 后面、<p:timing> 前面。
 * XML 照抄本机 PowerPoint 自己写出来的样子（make-reference.ps1 里用 SlideShowTransition.EntryEffect = 3954 生成）。
 * 平滑切换只认对象名：两页里名字相同的对象，它会从原位置移到新位置。名字以 !! 开头时按名字强行配对。
 */
export const MORPH = 3954

/** 切换时长（毫秒）。和网页版翻页时元素移动的时长接近 */
export const MORPH_MS = 700

/**
 * 平滑切换的 XML。
 * 用 AlternateContent 包起来：认得 p159 的新版本用平滑切换，老版本和 WPS 退回到淡入淡出，不会出错。
 */
export function morphXml(): string {
  return (
    '<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006">' +
    '<mc:Choice xmlns:p159="http://schemas.microsoft.com/office/powerpoint/2015/09/main" Requires="p159">' +
    `<p:transition spd="med" xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" p14:dur="${MORPH_MS}"><p159:morph option="byObject"/></p:transition>` +
    '</mc:Choice>' +
    '<mc:Fallback><p:transition spd="med"><p:fade/></p:transition></mc:Fallback>' +
    '</mc:AlternateContent>'
  )
}
